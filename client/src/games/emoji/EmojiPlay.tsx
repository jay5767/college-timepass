import { useEffect, useMemo, useState, type FormEvent } from "react";
import { motion } from "framer-motion";
import {
  Check,
  Crown,
  HelpCircle,
  Lightbulb,
  LogOut,
  SkipForward,
  Smile,
  Sparkles,
  Tag,
} from "lucide-react";
import { PLANNED_GAME_CATALOG } from "@ctp/shared";
import type { GamePlayProps } from "../../registry/GameRegistry";
import { useSocket } from "../../context/SocketContext";
import { useSound } from "../../context/SoundContext";
import { CountdownRing } from "../../components/CountdownRing";
import { PlayerAvatar } from "../../components/PlayerAvatar";
import { HowToPlayModal } from "../../components/HowToPlayModal";
import { TwemojiText } from "../../components/TwemojiText";

type EmojiHintKind = "emoji_meaning";

interface EmojiRevealData {
  puzzleId: string;
  emojis: string;
  answer: string;
  aliases: string[];
  category: string;
  difficulty: 1 | 2 | 3;
  explanation: string;
  solversOrdered: Array<{
    playerId: string;
    nickname: string;
    elapsedMs: number;
    isFirst: boolean;
    points: number;
  }>;
  pointsGained: Record<string, number>;
}

interface EmojiView {
  phase: "INTRO" | "SOLVE" | "REVEAL";
  roundNumber: number;
  totalRounds: number;
  phaseDeadline: number | null;
  phaseTotalSec: number;
  answerMode?: "type" | "options";
  hintsEnabled: boolean;
  category: string;
  difficulty: 1 | 2 | 3;
  emojis: string | null;
  wordCount: number;
  blanks: string | null;
  options?: string[] | null;
  myPickedOption?: number | null;
  solvedPlayerIds: string[];
  mySolve: {
    elapsedMs: number;
    isFirst: boolean;
    points: number;
  } | null;
  myUsedHints: EmojiHintKind[];
  myMeaningHint: string | null;
  myFeedback: {
    status: "close" | "wrong";
    message: string;
    at: number;
  } | null;
  scores: Record<string, number>;
  firstSolveCount: Record<string, number>;
  reveal: EmojiRevealData | null;
}

const DIFFICULTY_META: Record<1 | 2 | 3, { label: string; style: string }> = {
  1: {
    label: "Easy · 100 base",
    style: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/35",
  },
  2: {
    label: "Medium · 150 base",
    style: "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/35",
  },
  3: {
    label: "Hard · 200 base",
    style: "bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/35",
  },
};

export function EmojiPlay({ room, sendAction }: GamePlayProps) {
  const { leaveRoom } = useSocket();
  const { playSound } = useSound();
  const game = (room.gameView as EmojiView | null | undefined) ?? null;

  const [howToOpen, setHowToOpen] = useState(false);
  const [guess, setGuess] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [shakeKey, setShakeKey] = useState(0);

  const self = room.players.find((p) => p.id === room.selfId);
  const isHost = Boolean(self?.isHost);
  const isSpectator = Boolean(self?.spectator);
  const meta =
    room.availableGames.find((g) => g.id === "emoji-decoder") ??
    PLANNED_GAME_CATALOG.find((g) => g.id === "emoji-decoder")!;

  useEffect(() => {
    setGuess("");
    setErrorMsg(null);
  }, [game?.roundNumber, game?.phase]);

  useEffect(() => {
    if (game?.myFeedback?.at) {
      setShakeKey((k) => k + 1);
      playSound(game.myFeedback.status === "close" ? "notify" : "tick");
    }
  }, [game?.myFeedback?.at, game?.myFeedback?.status, playSound]);

  useEffect(() => {
    if (game?.mySolve) {
      playSound("success");
    }
  }, [game?.mySolve, playSound]);

  const sortedStandings = useMemo(() => {
    if (!game) return [];
    return [...room.players]
      .filter((p) => !p.spectator)
      .sort((a, b) => (game.scores[b.id] ?? 0) - (game.scores[a.id] ?? 0));
  }, [room.players, game]);

  if (!game) return null;

  const diffMeta = DIFFICULTY_META[game.difficulty];

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (game.phase !== "SOLVE" || isSpectator || game.mySolve) return;
    const cleaned = guess.trim();
    if (!cleaned) return;
    setErrorMsg(null);
    const res = await sendAction("submit_guess", { text: cleaned });
    if (!res.ok) {
      setErrorMsg(res.error ?? "Guess failed.");
      setShakeKey((k) => k + 1);
    } else {
      setGuess("");
    }
  };

  const handleHint = async (kind: EmojiHintKind) => {
    if (game.phase !== "SOLVE" || isSpectator || game.mySolve) return;
    const res = await sendAction("use_hint", { kind });
    if (!res.ok) {
      setErrorMsg(res.error ?? "Hint unavailable.");
    } else {
      playSound("tap");
    }
  };

  const handlePickOption = async (optionIndex: number) => {
    if (
      game.phase !== "SOLVE" ||
      isSpectator ||
      game.mySolve ||
      (game.myPickedOption !== null && game.myPickedOption !== undefined)
    ) {
      return;
    }
    setErrorMsg(null);
    const res = await sendAction("submit_option", { optionIndex });
    if (!res.ok) {
      setErrorMsg(res.error ?? "Option failed.");
    } else {
      playSound("tap");
    }
  };

  return (
    <div className="ctp-container py-6 space-y-6">
      {/* PhaseHeader */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border)] pb-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono-tabular uppercase tracking-wider text-[var(--muted)]">
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border border-fuchsia-500/35 bg-fuchsia-500/10 text-fuchsia-600 dark:text-fuchsia-400 font-semibold">
              <Smile className="w-3 h-3" /> Emoji Decoder
            </span>
            <span className="px-2.5 py-0.5 rounded-full border border-[var(--border)] bg-[var(--surface)] font-semibold text-[var(--text)]">
              Puzzle {game.roundNumber} / {game.totalRounds}
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border border-pink-500/35 bg-pink-500/10 text-pink-600 dark:text-pink-400 font-semibold">
              <Tag className="w-3 h-3" /> {game.category}
            </span>
            <span className={`px-2.5 py-0.5 rounded-full border font-semibold ${diffMeta.style}`}>
              {diffMeta.label}
            </span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
            {game.phase === "INTRO" && "Decoding Next Emoji Clue..."}
            {game.phase === "SOLVE" && "Decode the Emoji Sequence!"}
            {game.phase === "REVEAL" && `Answer: ${game.reveal?.answer ?? ""}`}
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
        {/* Main Puzzle Column */}
        <div className="lg:col-span-8 space-y-5">
          {game.phase === "INTRO" && (
            <div className="rounded-2xl border border-fuchsia-500/35 bg-gradient-to-br from-fuchsia-500/15 via-pink-500/10 to-amber-500/10 p-10 text-center space-y-4">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[var(--bg)] border border-[var(--border)] text-xs font-mono-tabular uppercase tracking-wider">
                <Sparkles className="w-3.5 h-3.5 text-fuchsia-500" />
                {game.category} · {game.wordCount} {game.wordCount === 1 ? "word" : "words"}
              </div>
              <div className="text-3xl sm:text-4xl font-bold tracking-tight">
                Puzzle {game.roundNumber} of {game.totalRounds}
              </div>
              <p className="text-sm text-[var(--muted)]">
                First correct solver gets +25 bonus points!
              </p>
            </div>
          )}

          {game.phase !== "INTRO" && (
            <div className="space-y-5">
              {/* Emoji Stage */}
              <div className="rounded-2xl border border-fuchsia-500/30 bg-gradient-to-br from-fuchsia-500/12 via-[var(--surface)] to-amber-500/10 p-6 sm:p-8 flex flex-col items-center gap-5 text-center">
                <div className="w-full flex flex-wrap items-center justify-between gap-2 text-xs font-mono-tabular">
                  <span className="text-fuchsia-600 dark:text-fuchsia-400 font-semibold uppercase tracking-wider">
                    {game.category} · {game.wordCount} {game.wordCount === 1 ? "WORD" : "WORDS"}
                  </span>
                  {game.phase === "SOLVE" && isHost && (
                    <button
                      type="button"
                      data-testid="emoji-skip-btn"
                      onClick={() => void sendAction("skip_puzzle")}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-[var(--muted)] hover:text-[var(--text)] transition-colors"
                    >
                      <SkipForward className="w-3.5 h-3.5" /> Skip Puzzle
                    </button>
                  )}
                </div>

                <motion.div
                  key={`${game.roundNumber}-${game.phase}`}
                  initial={{ scale: 0.85, opacity: 0.6 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ type: "spring", stiffness: 280, damping: 20 }}
                  data-testid="emoji-clue-display"
                  className="py-4 px-6 rounded-2xl bg-[var(--bg)]/85 border border-[var(--border)] shadow-inner min-h-[104px] flex items-center justify-center"
                >
                  <TwemojiText
                    text={game.reveal?.emojis ?? game.emojis ?? ""}
                    className="inline-flex flex-wrap items-center justify-center gap-3 sm:gap-4"
                    imgClassName="w-12 h-12 sm:w-16 sm:h-16 drop-shadow-sm"
                  />
                </motion.div>

                {game.phase === "SOLVE" && game.blanks && (
                  <div
                    data-testid="emoji-blanks"
                    className="font-mono-tabular text-base sm:text-xl font-bold tracking-wider px-4 py-2 rounded-xl border border-[var(--border)] bg-[var(--bg)]"
                  >
                    {game.blanks}
                  </div>
                )}

                {game.myMeaningHint && game.phase === "SOLVE" && (
                  <div
                    data-testid="emoji-meaning-chip"
                    className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl border border-amber-500/40 bg-amber-500/12 text-amber-700 dark:text-amber-300 text-xs font-semibold"
                  >
                    <Lightbulb className="w-3.5 h-3.5 text-amber-500" />
                    <span>
                      Hint: <TwemojiText text={game.myMeaningHint} />
                    </span>
                  </div>
                )}

                {/* Hint Buttons */}
                {game.phase === "SOLVE" && game.hintsEnabled && !isSpectator && !game.mySolve && (
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      data-testid="emoji-hint-meaning"
                      disabled={game.myUsedHints.includes("emoji_meaning")}
                      onClick={() => void handleHint("emoji_meaning")}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--bg)] text-xs font-semibold hover:border-amber-500/50 disabled:opacity-40 transition-colors"
                    >
                      <Lightbulb className="w-3.5 h-3.5 text-amber-500" />
                      <span>Emoji Meaning (-20%)</span>
                    </button>
                  </div>
                )}

                {/* Revealed Answer + Explanation */}
                {game.phase === "REVEAL" && game.reveal && (
                  <div className="space-y-3 w-full max-w-lg pt-2 border-t border-[var(--border)]">
                    <h2 data-testid="emoji-reveal-answer" className="text-2xl sm:text-3xl font-bold tracking-tight">
                      {game.reveal.answer}
                    </h2>
                    <p className="text-sm text-[var(--muted)]">
                      <TwemojiText text={game.reveal.explanation} />
                    </p>
                    {game.reveal.aliases.length > 0 && (
                      <p className="text-xs text-[var(--muted)]">
                        Also accepted: {game.reveal.aliases.join(", ")}
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* 4-Choice Options Mode */}
              {game.phase === "SOLVE" &&
                game.answerMode === "options" &&
                game.options &&
                !isSpectator && (
                  <div className="ctp-card space-y-3">
                    <div className="flex items-center justify-between text-xs font-mono-tabular text-[var(--muted)]">
                      <span>Pick the matching answer</span>
                      <span>
                        Solved: {game.solvedPlayerIds.length}/{sortedStandings.length}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {game.options.map((opt, idx) => {
                        const picked = game.myPickedOption === idx;
                        const locked =
                          Boolean(game.mySolve) ||
                          (game.myPickedOption !== null && game.myPickedOption !== undefined);
                        return (
                          <button
                            key={idx}
                            type="button"
                            data-testid={`emoji-option-${idx}`}
                            disabled={locked}
                            onClick={() => void handlePickOption(idx)}
                            className={`flex items-center gap-3 p-3.5 rounded-xl border text-left font-semibold transition-all ${
                              picked && game.mySolve
                                ? "border-emerald-500 bg-emerald-500/15 text-emerald-500"
                                : picked
                                  ? "border-rose-500 bg-rose-500/15 text-rose-500"
                                  : "border-[var(--border)] bg-[var(--bg)] hover:border-fuchsia-500/60 hover:bg-fuchsia-500/5 disabled:opacity-50"
                            }`}
                          >
                            <span className="w-7 h-7 rounded-lg border border-[var(--border)] flex items-center justify-center text-xs font-mono-tabular font-bold shrink-0">
                              {["A", "B", "C", "D"][idx]}
                            </span>
                            <span className="text-sm sm:text-base leading-snug">{opt}</span>
                          </button>
                        );
                      })}
                    </div>
                    {errorMsg && (
                      <p className="text-sm font-medium text-rose-500" role="alert">
                        {errorMsg}
                      </p>
                    )}
                  </div>
                )}

              {/* Guess Input Form (Typed Mode) */}
              {game.phase === "SOLVE" &&
                game.answerMode !== "options" &&
                !isSpectator &&
                !game.mySolve && (
                <motion.form
                  key={shakeKey}
                  animate={shakeKey > 0 ? { x: [0, -8, 8, -5, 5, 0] } : undefined}
                  transition={{ duration: 0.3 }}
                  onSubmit={handleSubmit}
                  className="ctp-card space-y-3"
                >
                  <div className="flex items-center justify-between text-xs font-mono-tabular text-[var(--muted)]">
                    <span>Type your answer — unlimited guesses until timer ends</span>
                    <span>Solved: {game.solvedPlayerIds.length}/{sortedStandings.length}</span>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-3">
                    <input
                      id="emoji-guess-input"
                      type="text"
                      value={guess}
                      onChange={(e) => setGuess(e.target.value)}
                      placeholder="Decode the emoji clue..."
                      autoComplete="off"
                      autoFocus
                      className="ctp-input flex-1 text-base font-medium"
                    />
                    <button
                      type="submit"
                      disabled={!guess.trim()}
                      className="ctp-btn-primary sm:w-36 shrink-0 disabled:opacity-45"
                    >
                      Decode
                    </button>
                  </div>
                  {errorMsg && (
                    <p className="text-sm font-medium text-rose-500" role="alert">
                      {errorMsg}
                    </p>
                  )}
                  {!errorMsg && game.myFeedback && (
                    <p
                      data-testid="emoji-guess-feedback"
                      role="status"
                      className={`text-sm font-semibold flex items-center gap-1.5 ${
                        game.myFeedback.status === "close" ? "text-amber-500" : "text-rose-500"
                      }`}
                    >
                      {game.myFeedback.status === "close" && <Sparkles className="w-4 h-4" />}
                      <span>{game.myFeedback.message}</span>
                    </p>
                  )}
                </motion.form>
              )}

              {/* Solved Status Banner */}
              {game.phase === "SOLVE" && game.mySolve && (
                <div className="rounded-2xl border-2 border-emerald-500/50 bg-emerald-500/10 p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 text-emerald-700 dark:text-emerald-300 font-semibold">
                    <Check className="w-5 h-5 text-emerald-500" />
                    <span>
                      Decoded in {(game.mySolve.elapsedMs / 1000).toFixed(1)}s! +{game.mySolve.points} pts
                      {game.mySolve.isFirst ? " (First Solve +25!)" : ""}
                    </span>
                  </div>
                  <span className="text-xs font-mono-tabular text-[var(--muted)]">
                    Waiting for remaining players...
                  </span>
                </div>
              )}

              {/* Reveal Solve Order List & Next Button */}
              {game.phase === "REVEAL" && game.reveal && (
                <div className="ctp-card space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h3 className="text-xs font-mono-tabular uppercase tracking-wider font-semibold text-[var(--muted)]">
                      Solve Order
                    </h3>
                    {isHost ? (
                      <button
                        type="button"
                        data-testid="emoji-next-btn"
                        onClick={() => void sendAction("next_puzzle")}
                        className="ctp-btn-primary px-6"
                      >
                        <span>
                          {game.roundNumber >= game.totalRounds ? "Finish Match" : "Next Puzzle"}
                        </span>
                      </button>
                    ) : (
                      <span className="text-xs font-mono-tabular text-[var(--muted)]">
                        Waiting for host...
                      </span>
                    )}
                  </div>

                  {game.reveal.solversOrdered.length === 0 ? (
                    <p className="text-sm text-[var(--muted)]">Nobody cracked this puzzle in time!</p>
                  ) : (
                    <div className="space-y-2">
                      {game.reveal.solversOrdered.map((s, idx) => (
                        <div
                          key={s.playerId}
                          className="flex items-center justify-between px-3 py-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] text-sm"
                        >
                          <div className="flex items-center gap-2">
                            <span className="font-mono-tabular text-xs font-bold text-[var(--muted)] w-5">
                              #{idx + 1}
                            </span>
                            <span className="font-semibold">{s.nickname}</span>
                            {s.isFirst && (
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/35">
                                <Crown className="w-3 h-3" /> +25 First
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-3 font-mono-tabular">
                            <span className="text-xs text-[var(--muted)]">
                              {(s.elapsedMs / 1000).toFixed(1)}s
                            </span>
                            <span className="font-bold text-emerald-600 dark:text-emerald-400">
                              +{s.points}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Standings Sidebar */}
        <aside className="lg:col-span-4 ctp-card space-y-4">
          <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
            <h2 className="text-xs font-mono-tabular uppercase tracking-wider font-semibold text-fuchsia-600 dark:text-fuchsia-400">
              Standings
            </h2>
            <span className="text-xs font-mono-tabular text-[var(--muted)]">
              {game.phase === "SOLVE"
                ? `${game.solvedPlayerIds.length}/${sortedStandings.length} solved`
                : `${sortedStandings.length} players`}
            </span>
          </div>

          <div className="space-y-2">
            {sortedStandings.map((p, idx) => {
              const score = game.scores[p.id] ?? 0;
              const solved = game.solvedPlayerIds.includes(p.id);
              const firsts = game.firstSolveCount[p.id] ?? 0;
              const gained = game.reveal?.pointsGained[p.id] ?? 0;
              return (
                <div
                  key={p.id}
                  className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border ${
                    p.id === room.selfId
                      ? "border-fuchsia-500/45 bg-fuchsia-500/8"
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
                        {firsts > 0 && (
                          <span className="text-[10px] font-mono-tabular px-1.5 py-0.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 font-bold">
                            ⚡{firsts}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] font-mono-tabular text-[var(--muted)]">
                        {game.phase === "REVEAL" && gained > 0
                          ? `+${gained} pts`
                          : solved
                            ? "✓ Decoded"
                            : "Decoding..."}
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
