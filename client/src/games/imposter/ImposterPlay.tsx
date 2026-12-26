import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { motion } from "framer-motion";
import { ConnectionState } from "livekit-client";
import {
  AlertTriangle,
  Check,
  EyeOff,
  HelpCircle,
  Lock,
  LogOut,
  Mic,
  MicOff,
  Pin,
  Radio,
  ShieldCheck,
  SkipForward,
  Sparkles,
  UserX,
  Vote,
} from "lucide-react";
import type { GamePlayProps } from "../../registry/GameRegistry";
import { useSocket } from "../../context/SocketContext";
import { useVoice } from "../../context/VoiceContext";
import { useToast } from "../../components/Toast";
import { CountdownRing } from "../../components/CountdownRing";
import { PlayerAvatar } from "../../components/PlayerAvatar";
import { PlayerChip } from "../../components/PlayerChip";
import { HowToPlayModal } from "../../components/HowToPlayModal";
import { ImposterRoleArt } from "../../components/GameArtwork";

interface ImposterClueView {
  id: string;
  playerId: string;
  nickname: string;
  pass: number;
  word: string;
  timedOut: boolean;
}

interface ImposterVoteView {
  voterId: string;
  voterName: string;
  targetId: string;
  targetName: string;
}

interface ImposterClientView {
  round: number;
  totalRounds: number;
  clueStyle: "one_word" | "sentence";
  voiceMode: boolean;
  voiceSpeakScope: "full_round" | "discussion_only";
  phase:
    | "ROLE_REVEAL"
    | "CLUES"
    | "DISCUSSION"
    | "VOTING"
    | "VOTE_REVEAL"
    | "IMPOSTER_GUESS"
    | "ROUND_RESULT";
  phaseDeadline: number | null;
  phaseTotalSec: number;
  role: "crew" | "imposter" | "spectator";
  isAlive: boolean;
  isEjected: boolean;
  secretWord: string | null;
  categoryName: string | null;
  hint: string | null;
  hasSeenRole: boolean;
  seenRoleCount: number;
  aliveCount: number;
  aliveIds: string[];
  ejectedIds: string[];
  turnOrder: string[];
  activePlayerId: string | null;
  currentPass: number;
  totalPasses: number;
  typingPlayerId: string | null;
  clues: ImposterClueView[];
  suspectMarkers: Record<string, string | null>;
  readyToVoteIds: string[];
  myVote: string | null;
  myVoteLocked: boolean;
  lockedVoteIds: string[];
  isRevote: boolean;
  revoteCandidates: string[];
  voteRevealEntries: ImposterVoteView[];
  voteRevealStartedAt: number;
  lastEjectedId: string | null;
  lastEjectedRole: "imposter" | "crew" | null;
  guessingImposterId: string | null;
  imposterGuessText: string | null;
  imposterGuessCorrect: boolean | null;
  scores: Record<string, number>;
  roundPointsDelta: Record<string, number> | null;
  roundWinner: "crew" | "imposters" | "void" | null;
  roundWinReason: string | null;
  revealedImposterIds: string[];
}

const PHASE_TITLES: Record<ImposterClientView["phase"], string> = {
  ROLE_REVEAL: "Role Reveal",
  CLUES: "Evidence Clues",
  DISCUSSION: "Table Debate",
  VOTING: "Secret Ballot",
  VOTE_REVEAL: "Ballot Reveal",
  IMPOSTER_GUESS: "Imposter Last Chance",
  ROUND_RESULT: "Case Closed",
};

const PLAYER_ACCENTS = [
  "#6366f1",
  "#10b981",
  "#f59e0b",
  "#ec4899",
  "#06b6d4",
  "#8b5cf6",
  "#f97316",
  "#14b8a6",
];

export default function ImposterPlay({ room, sendAction }: GamePlayProps) {
  const { leaveRoom, getServerNow } = useSocket();
  const { showToast } = useToast();
  const {
    activeChannel,
    connState,
    muted: voiceMuted,
    joiningId: voiceJoiningId,
    liveParticipants,
    joinChannel: joinVoiceChannel,
    toggleMute: toggleVoiceMute,
    setMicrophoneEnabled,
  } = useVoice();
  const view = room.gameView as ImposterClientView | null;
  const roomVoiceId = `room:${room.code.toUpperCase()}`;
  const isInRoomVoice = activeChannel?.id === roomVoiceId && connState === ConnectionState.Connected;

  const [tapRevealed, setTapRevealed] = useState(false);
  const [clueInput, setClueInput] = useState("");
  const [clueError, setClueError] = useState<string | null>(null);
  const [submittingClue, setSubmittingClue] = useState(false);
  const [selectedVote, setSelectedVote] = useState<string | null>(null);
  const [guessInput, setGuessInput] = useState("");
  const [guessError, setGuessError] = useState<string | null>(null);
  const [howToOpen, setHowToOpen] = useState(false);
  const [revealedVotesCount, setRevealedVotesCount] = useState(0);
  const crewWinPlayedRoundRef = useRef<number | null>(null);
  const roleRevealPlayedRef = useRef(false);

  const typingTimerRef = useRef<number | null>(null);
  const self = room.players.find((p) => p.id === room.selfId);
  const isHost = Boolean(self?.isHost);
  const gameMeta = room.availableGames.find((g) => g.id === "imposter");

  const playerById = useMemo(
    () => new Map(room.players.map((p) => [p.id, p])),
    [room.players]
  );

  const playerAccentMap = useMemo(() => {
    const map: Record<string, string> = {};
    room.players.forEach((p, idx) => {
      map[p.id] = PLAYER_ACCENTS[idx % PLAYER_ACCENTS.length];
    });
    return map;
  }, [room.players]);

  useEffect(() => {
    setTapRevealed(false);
    setClueInput("");
    setClueError(null);
    setGuessInput("");
    setGuessError(null);
    if (view?.phase === "VOTING") {
      setSelectedVote(view.myVote ?? null);
    }
  }, [view?.phase, view?.round, view?.isRevote]);

  useEffect(() => {
    if (!view || view.phase !== "VOTE_REVEAL") {
      setRevealedVotesCount(0);
      return;
    }
    const update = () => {
      const elapsed = Math.max(0, getServerNow() - view.voteRevealStartedAt);
      const count = Math.min(view.voteRevealEntries.length, Math.floor(elapsed / 650) + 1);
      setRevealedVotesCount(count);
    };
    update();
    const id = window.setInterval(update, 150);
    return () => window.clearInterval(id);
  }, [view?.phase, view?.voteRevealStartedAt, view?.voteRevealEntries.length, getServerNow]);

  // Automatic turn & discussion microphone gating when Voice Mode uses "discussion_only"
  useEffect(() => {
    if (!view?.voiceMode || !isInRoomVoice) return;
    if (view.voiceSpeakScope !== "discussion_only") return;
    if (!view.isAlive) {
      void setMicrophoneEnabled(false);
      return;
    }
    if (view.phase === "CLUES") {
      const shouldSpeak = view.activePlayerId === room.selfId;
      void setMicrophoneEnabled(shouldSpeak);
    } else if (view.phase === "DISCUSSION") {
      void setMicrophoneEnabled(true);
    } else {
      void setMicrophoneEnabled(false);
    }
  }, [
    view?.voiceMode,
    view?.voiceSpeakScope,
    view?.phase,
    view?.activePlayerId,
    view?.isAlive,
    room.selfId,
    isInRoomVoice,
    setMicrophoneEnabled,
  ]);

  // Play custom victory sound ONLY at the end of the entire Imposter match
  useEffect(() => {
    if (!view) return;
    if (view.phase === "ROLE_REVEAL" && view.round === 1) {
      crewWinPlayedRoundRef.current = null;
      roleRevealPlayedRef.current = false;
      return;
    }
    const isFinalOutcome =
      room.status === "RESULTS" ||
      (view.phase === "ROUND_RESULT" && view.round >= view.totalRounds);
    if (!isFinalOutcome) return;
    if (view.roundWinner !== "crew" && view.roundWinner !== "imposters") return;
    if (crewWinPlayedRoundRef.current === view.round) return;
    crewWinPlayedRoundRef.current = view.round;
    try {
      const src =
        view.roundWinner === "crew"
          ? "/sounds/imposter-crew-win.mp3"
          : "/sounds/imposter-imposter-win.mp3";
      const audio = new Audio(src);
      audio.volume = 0.55;
      void audio.play().catch(() => {});
    } catch {
      // ignore
    }
  }, [view?.phase, view?.roundWinner, view?.round, view?.totalRounds, room.status]);

  const suspectCounts = useMemo(() => {
    const map: Record<string, number> = {};
    if (!view) return map;
    for (const targetId of Object.values(view.suspectMarkers)) {
      if (targetId) map[targetId] = (map[targetId] ?? 0) + 1;
    }
    return map;
  }, [view?.suspectMarkers]);

  if (!view) {
    return (
      <div className="ctp-container py-12">
        <div className="ctp-card text-center text-sm text-[var(--muted)]">
          Dealing secret roles...
        </div>
      </div>
    );
  }

  const cardRevealed = tapRevealed;
  const activePlayer = room.players.find((p) => p.id === view.activePlayerId);
  const isMyClueTurn = view.phase === "CLUES" && view.activePlayerId === room.selfId;
  const isSentenceMode = view.clueStyle === "sentence";

  const handleClueTyping = (val: string) => {
    setClueInput(val);
    setClueError(null);
    if (!isMyClueTurn) return;
    void sendAction("clue_typing", { typing: val.trim().length > 0 });
    if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
    typingTimerRef.current = window.setTimeout(() => {
      void sendAction("clue_typing", { typing: false });
    }, 1500);
  };

  const handleClueSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setClueError(null);
    setSubmittingClue(true);
    const res = await sendAction("submit_clue", { word: clueInput });
    setSubmittingClue(false);
    if (!res.ok) {
      setClueError(res.error ?? "Invalid clue.");
      return;
    }
    setClueInput("");
  };

  const handleVoteSelect = async (targetId: string) => {
    if (view.myVoteLocked || !view.isAlive) return;
    setSelectedVote(targetId);
    await sendAction("cast_vote", { targetId, lock: false });
  };

  const handleLockVote = async () => {
    if (!selectedVote || view.myVoteLocked) return;
    const res = await sendAction("cast_vote", { targetId: selectedVote, lock: true });
    if (!res.ok) showToast(res.error ?? "Could not lock vote", "error");
  };

  const handleGuessSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setGuessError(null);
    const res = await sendAction("guess_word", { guess: guessInput });
    if (!res.ok) setGuessError(res.error ?? "Enter a guess.");
  };

  const visibleVotes = view.voteRevealEntries.slice(0, revealedVotesCount);
  const voteTally = new Map<string, number>();
  for (const v of visibleVotes) {
    voteTally.set(v.targetId, (voteTally.get(v.targetId) ?? 0) + 1);
  }

  return (
    <div className="ctp-container py-6 space-y-6">
      {/* Detective Mystery Banner Header */}
      <div className="rounded-xl border border-indigo-500/30 bg-gradient-to-r from-indigo-500/10 via-violet-500/5 to-rose-500/10 p-5 flex items-start justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono-tabular uppercase tracking-wider">
            <span className="px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 font-semibold">
              Imposter
            </span>
            <span className="text-[var(--muted)]">
              Round {view.round} of {view.totalRounds}
            </span>
            <span className="px-2 py-0.5 rounded-full border border-[var(--border)] bg-[var(--bg)] text-[var(--muted)]">
              {view.voiceMode ? "Voice Mode" : isSentenceMode ? "Sentence Mode" : "One-Word Mode"}
            </span>
            {view.phase === "CLUES" && (
              <span className="text-[var(--muted)]">
                · Pass {view.currentPass}/{view.totalPasses}
              </span>
            )}
          </div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {PHASE_TITLES[view.phase]}
          </h1>
          {view.isEjected && (
            <p className="text-xs text-rose-500 font-medium">
              You were ejected — spectating until next round.
            </p>
          )}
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
            onClick={async () => {
              await leaveRoom();
              window.location.href = "/";
            }}
            aria-label="Leave room"
            className="ctp-btn-secondary min-h-[44px] min-w-[44px] p-0"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Voice Mode Bar */}
      {view.voiceMode && (
        <div className="rounded-2xl border border-purple-300 dark:border-purple-500/35 bg-purple-50 dark:bg-[linear-gradient(145deg,rgba(24,14,44,0.75),rgba(10,7,20,0.9))] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-purple-500/15 dark:bg-purple-500/20 border border-purple-400/40 flex items-center justify-center shrink-0">
              <Radio className={`w-4 h-4 ${isInRoomVoice ? "text-emerald-500 dark:text-emerald-400 animate-pulse" : "text-purple-600 dark:text-purple-300"}`} />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-extrabold text-[var(--text)] flex items-center gap-2 flex-wrap">
                <span>Oral Voice Mode Active</span>
                <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded-full border border-purple-400/40 bg-purple-500/15 text-purple-700 dark:text-purple-200">
                  {view.voiceSpeakScope === "discussion_only"
                    ? "Discussion Round + Turn Speaker"
                    : "Full Round Open Mic"}
                </span>
              </div>
              <p className="text-[11px] text-[var(--muted)] truncate">
                {view.voiceSpeakScope === "discussion_only"
                  ? "Only the active turn speaker unmutes during clues; everyone speaks in Discussion."
                  : "All players hear each other throughout the entire round."}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {!isInRoomVoice ? (
              <button
                type="button"
                disabled={voiceJoiningId === roomVoiceId}
                onClick={() =>
                  void joinVoiceChannel({
                    id: roomVoiceId,
                    name: `Room ${room.code} Voice`,
                    description: "Imposter Oral Voice Mode",
                    maxParticipants: 24,
                  })
                }
                className="btn fx-26 !py-2 !px-4 !rounded-xl !text-xs font-bold"
                style={
                  {
                    "--bink": "#8b5cf6",
                    "--bsurf": "#130d24",
                    color: "#ffffff",
                    borderColor: "rgba(168,85,247,0.6)",
                  } as React.CSSProperties
                }
              >
                <span className="btn-label inline-flex items-center gap-1.5">
                  <Mic className="w-3.5 h-3.5" />
                  {voiceJoiningId === roomVoiceId ? "Connecting…" : "Connect Mic"}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void toggleVoiceMute()}
                className={`px-3.5 py-2 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 transition ${
                  voiceMuted
                    ? "border-red-400/50 bg-red-500/20 text-red-200"
                    : "border-emerald-400/50 bg-emerald-500/15 text-emerald-200"
                }`}
              >
                {voiceMuted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                {voiceMuted ? "Mic Muted" : "Mic Live"}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Centered Focal Workspace */}
      <main className="min-h-[360px] flex flex-col justify-center">
        {view.phase === "ROLE_REVEAL" && (
          <div className="max-w-md w-full mx-auto space-y-5 text-center">
            {view.roundWinReason && (
              <p className="text-xs text-[var(--muted)] border border-[var(--border)] rounded-xl px-3 py-2">
                {view.roundWinReason}
              </p>
            )}

            <button
              type="button"
              onClick={() => {
                setTapRevealed((v) => {
                  const next = !v;
                  if (next && view.round === 1 && !roleRevealPlayedRef.current) {
                    roleRevealPlayedRef.current = true;
                    try {
                      const audio = new Audio("/sounds/imposter-role-reveal.mp3");
                      audio.volume = 0.55;
                      void audio.play().catch(() => {});
                    } catch {
                      // ignore
                    }
                  }
                  return next;
                });
              }}
              aria-label="Reveal secret role card"
              style={{ perspective: "1200px" }}
              className="w-full block text-center cursor-pointer select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--text)] rounded-2xl"
            >
              <motion.div
                key={cardRevealed ? `revealed-${view.role}-${view.round}` : `sealed-${view.round}`}
                initial={cardRevealed ? { rotateY: -75, scale: 0.94 } : false}
                animate={{ rotateY: 0, scale: 1 }}
                transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
                className={`pointer-events-none relative overflow-hidden rounded-2xl p-7 min-h-[280px] flex flex-col items-center justify-center gap-3.5 border-2 ${
                  !cardRevealed
                    ? "border-indigo-500/45 bg-gradient-to-br from-indigo-500/12 via-violet-500/8 to-slate-500/10 hover:border-indigo-500"
                    : view.role === "imposter"
                    ? "border-rose-500 bg-gradient-to-b from-rose-500/20 via-rose-500/10 to-orange-500/10 shadow-[0_0_45px_rgba(244,63,94,0.28)]"
                    : "border-emerald-500 bg-gradient-to-b from-emerald-500/18 via-teal-500/10 to-cyan-500/10 shadow-[0_0_40px_rgba(16,185,129,0.22)]"
                }`}
              >
                {!cardRevealed ? (
                  <>
                    {/* Scanning laser beam */}
                    <motion.div
                      aria-hidden="true"
                      animate={{ top: ["6%", "90%", "6%"] }}
                      transition={{ duration: 2.8, repeat: Infinity, ease: "easeInOut" }}
                      className="pointer-events-none absolute inset-x-4 h-0.5 bg-gradient-to-r from-transparent via-indigo-500 to-transparent opacity-80"
                    />
                    <span className="text-[10px] font-mono-tabular uppercase tracking-[0.25em] px-2.5 py-1 rounded-full border border-indigo-500/35 bg-indigo-500/10 text-indigo-600 dark:text-indigo-300 font-semibold">
                      Top Secret · Classified
                    </span>
                    <div className="relative flex items-center justify-center my-1">
                      <motion.span
                        aria-hidden="true"
                        animate={{ scale: [1, 1.45, 1], opacity: [0.45, 0, 0.45] }}
                        transition={{ duration: 2, repeat: Infinity, ease: "easeOut" }}
                        className="absolute w-14 h-14 rounded-full border border-indigo-500/60"
                      />
                      <div className="w-14 h-14 rounded-full border border-indigo-500/40 bg-indigo-500/15 flex items-center justify-center">
                        <EyeOff className="w-7 h-7 text-indigo-500" />
                      </div>
                    </div>
                    <div className="text-lg font-semibold">
                      Tap to reveal your dossier
                    </div>
                    <p className="text-xs text-[var(--muted)] max-w-[260px]">
                      Keep your screen hidden from people nearby.
                    </p>
                  </>
                ) : view.role === "crew" ? (
                  <>
                    {/* Expanding emerald shockwave */}
                    <motion.span
                      aria-hidden="true"
                      initial={{ scale: 0.35, opacity: 0.85 }}
                      animate={{ scale: 2.1, opacity: 0 }}
                      transition={{ duration: 0.7, ease: "easeOut" }}
                      className="pointer-events-none absolute w-28 h-28 rounded-full border-2 border-emerald-400"
                    />
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-mono-tabular uppercase tracking-[0.2em] px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 font-bold">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      Clearance Granted · {view.categoryName}
                    </span>
                    <ImposterRoleArt isImposter={false} />
                    <motion.div
                      initial={{ scale: 0.76 }}
                      animate={{ scale: 1 }}
                      transition={{ type: "spring", stiffness: 320, damping: 20 }}
                      data-testid="secret-word-display"
                      className="text-3xl sm:text-4xl font-bold tracking-tight"
                    >
                      {view.secretWord}
                    </motion.div>
                    <p className="text-xs text-[var(--muted)] max-w-[280px]">
                      {isSentenceMode
                        ? "Describe this word in a short sentence without giving it away."
                        : "Give clever one-word clues so crewmates recognize you."}
                    </p>
                  </>
                ) : view.role === "imposter" ? (
                  <>
                    {/* Expanding crimson breach shockwave */}
                    <motion.span
                      aria-hidden="true"
                      initial={{ scale: 0.3, opacity: 0.95 }}
                      animate={{ scale: 2.3, opacity: 0 }}
                      transition={{ duration: 0.8, ease: "easeOut" }}
                      className="pointer-events-none absolute w-32 h-32 rounded-full border-2 border-rose-500"
                    />
                    {/* Pulsing siren border aura */}
                    <motion.div
                      aria-hidden="true"
                      animate={{ opacity: [0.25, 0.7, 0.25] }}
                      transition={{ duration: 1.4, repeat: Infinity, ease: "easeInOut" }}
                      className="pointer-events-none absolute inset-0 rounded-2xl border-2 border-rose-500/60"
                    />
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-mono-tabular uppercase tracking-[0.2em] px-3 py-1 rounded-full bg-rose-500/20 border border-rose-500/50 text-rose-700 dark:text-rose-300 font-bold">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      Breach Alert · Secret Identity
                    </span>
                    <ImposterRoleArt isImposter={true} />
                    <motion.div
                      initial={{ scale: 1.85, rotate: -6 }}
                      animate={{ scale: 1, rotate: -1 }}
                      transition={{ type: "spring", stiffness: 380, damping: 18 }}
                      data-testid="imposter-role-display"
                      className="text-4xl font-black tracking-[0.08em] text-rose-600 dark:text-rose-400 drop-shadow-sm"
                    >
                      IMPOSTER
                    </motion.div>
                    <div className="space-y-1">
                      {view.categoryName && (
                        <p className="text-sm font-semibold">Category: {view.categoryName}</p>
                      )}
                      {view.hint && (
                        <p className="text-sm text-[var(--muted)]">Hint: {view.hint}</p>
                      )}
                      {!view.categoryName && !view.hint && (
                        <p className="text-xs text-[var(--muted)]">
                          No hint given. Listen closely and bluff your way through!
                        </p>
                      )}
                    </div>
                  </>
                ) : (
                  <p className="text-sm text-[var(--muted)]">Spectating this round.</p>
                )}
              </motion.div>
            </button>

            {view.isAlive && (
              <div className="space-y-2.5">
                <button
                  type="button"
                  disabled={view.hasSeenRole}
                  onClick={() => sendAction("seen_role")}
                  className="ctp-btn-primary w-full"
                >
                  {view.hasSeenRole
                    ? `Waiting for agents (${view.seenRoleCount}/${view.aliveCount})`
                    : "I've seen it"}
                </button>
                {isHost && view.hasSeenRole && (
                  <button
                    type="button"
                    onClick={() => sendAction("force_clues")}
                    className="ctp-btn-secondary w-full"
                  >
                    Continue to Clues Now
                  </button>
                )}
                <div className="h-1.5 w-full rounded-full bg-[var(--surface)] border border-[var(--border)] overflow-hidden">
                  <motion.div
                    className="h-full bg-indigo-500"
                    initial={false}
                    animate={{
                      width: `${Math.round((view.seenRoleCount / Math.max(1, view.aliveCount)) * 100)}%`,
                    }}
                    transition={{ duration: 0.25, ease: "easeOut" }}
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {view.phase === "CLUES" && (
          <div className="space-y-6">
            {/* Active Detective Spotlight */}
            <div className="ctp-card border-indigo-500/30 space-y-3">
              {view.voiceMode ? (
                isMyClueTurn ? (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-bold text-emerald-300 flex items-center gap-2">
                        <Mic className="w-4 h-4 animate-pulse" />
                        Your Turn — Say Your Clue Orally!
                      </span>
                      <span className="text-xs font-mono-tabular px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--bg)]">
                        {view.role === "crew" && view.secretWord
                          ? `Secret: ${view.secretWord}`
                          : "Role: Imposter"}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-purple-500/35 bg-purple-500/10 p-3.5">
                      <p className="text-xs text-white/80">
                        Speak your clue aloud into your mic, then click <strong>Pass Turn</strong> when finished.
                      </p>
                      <button
                        type="button"
                        onClick={() => sendAction("pass_turn")}
                        className="btn fx-26 !py-2.5 !px-5 !rounded-xl !text-xs font-bold shrink-0"
                        style={
                          {
                            "--bink": "#8b5cf6",
                            "--bsurf": "#130d24",
                            color: "#ffffff",
                            borderColor: "rgba(192,132,252,0.7)",
                          } as React.CSSProperties
                        }
                      >
                        <span className="btn-label inline-flex items-center gap-2">
                          <SkipForward className="w-4 h-4" />
                          Finished Speaking · Pass Turn
                        </span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-3 py-1">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-purple-500/20 border border-purple-400/40 flex items-center justify-center">
                        <Mic className="w-5 h-5 text-purple-300 animate-pulse" />
                      </div>
                      <div>
                        <div className="text-xs uppercase tracking-wider text-[var(--muted)]">
                          Speaking Orally
                        </div>
                        <div className="text-xl font-semibold flex items-center gap-2">
                          <span>{activePlayer?.nickname ?? "Player"}</span>
                          {liveParticipants.some(
                            (lp) => lp.displayName === activePlayer?.nickname && lp.isSpeaking
                          ) && (
                            <span className="inline-flex items-end gap-0.5 h-4">
                              <span className="w-1 bg-emerald-400 rounded-full animate-[bounce_0.55s_infinite]" style={{ height: "65%" }} />
                              <span className="w-1 bg-emerald-400 rounded-full animate-[bounce_0.45s_infinite_0.1s]" style={{ height: "100%" }} />
                              <span className="w-1 bg-emerald-400 rounded-full animate-[bounce_0.6s_infinite_0.2s]" style={{ height: "75%" }} />
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="text-xs font-mono-tabular text-[var(--muted)]">
                      Pass {view.currentPass} / {view.totalPasses}
                    </div>
                  </div>
                )
              ) : isMyClueTurn ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-semibold">
                      Your Turn —{" "}
                      {isSentenceMode
                        ? "describe with a short sentence"
                        : "type one clue word"}
                    </span>
                    <span className="text-xs font-mono-tabular px-2.5 py-1 rounded-lg border border-[var(--border)] bg-[var(--bg)]">
                      {view.role === "crew" && view.secretWord
                        ? `Secret: ${view.secretWord}`
                        : "Role: Imposter"}
                    </span>
                  </div>

                  <form onSubmit={handleClueSubmit} className="flex flex-col sm:flex-row gap-3">
                    <input
                      type="text"
                      value={clueInput}
                      onChange={(e) => handleClueTyping(e.target.value)}
                      placeholder={
                        isSentenceMode
                          ? "Describe it in a short sentence..."
                          : "One word only..."
                      }
                      maxLength={isSentenceMode ? 120 : 20}
                      autoFocus
                      aria-label={isSentenceMode ? "Sentence clue" : "One-word clue"}
                      className="ctp-input flex-1 min-w-0"
                    />
                    <button
                      type="submit"
                      disabled={submittingClue || !clueInput.trim()}
                      className="ctp-btn-primary sm:w-40 shrink-0"
                    >
                      Submit Clue
                    </button>
                  </form>

                  {clueError && (
                    <p className="text-sm font-medium text-rose-500" role="alert">
                      {clueError}
                    </p>
                  )}
                </>
              ) : (
                <div className="flex items-center justify-between gap-3 py-1">
                  <div>
                    <div className="text-xs uppercase tracking-wider text-[var(--muted)]">
                      On the Spot
                    </div>
                    <div className="text-xl font-semibold">
                      {activePlayer?.nickname ?? "Player"}
                      {view.typingPlayerId === view.activePlayerId && (
                        <span className="ml-2 text-xs font-mono-tabular text-indigo-500">
                          writing evidence...
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="text-xs font-mono-tabular text-[var(--muted)]">
                    Pass {view.currentPass} / {view.totalPasses}
                  </div>
                </div>
              )}
            </div>

            {/* Tabletop Evidence Board */}
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-[var(--muted)] flex items-center gap-1.5">
                  <Pin className="w-3.5 h-3.5 text-rose-500" /> Evidence Board ({view.clues.length})
                </span>
              </div>

              {view.clues.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[var(--border)] bg-[var(--bg)] py-10 text-center text-sm text-[var(--muted)]">
                  Evidence cards will pin here as each player speaks.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  {view.clues.map((c, idx) => {
                    const accent = playerAccentMap[c.playerId] ?? "#6366f1";
                    const author = playerById.get(c.playerId);
                    return (
                      <motion.div
                        key={c.id}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.18, ease: "easeOut" }}
                        style={{
                          borderLeftWidth: "4px",
                          borderLeftColor: accent,
                        }}
                        className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-4 space-y-2"
                      >
                        <div className="flex items-center justify-between text-xs text-[var(--muted)]">
                          <span className="font-semibold flex items-center gap-2 truncate">
                            {author && (
                              <PlayerAvatar
                                avatarId={author.avatarId}
                                initials={author.initials}
                                size="xs"
                              />
                            )}
                            <span className="truncate">{c.nickname}</span>
                          </span>
                          <span className="font-mono-tabular shrink-0 ml-2">
                            Pass {c.pass} · #{idx + 1}
                          </span>
                        </div>
                        <div
                          className={`text-base font-medium leading-snug break-words ${
                            c.timedOut ? "text-[var(--muted)] italic" : ""
                          }`}
                        >
                          {c.word}
                        </div>
                      </motion.div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {view.phase === "DISCUSSION" && (
          <div className="space-y-5">
            {/* Prominent Direct Admin Voting Prompt */}
            <div className="rounded-2xl border-2 border-indigo-500/45 bg-gradient-to-r from-indigo-500/12 via-violet-500/8 to-rose-500/10 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div className="space-y-0.5">
                <div className="text-xs font-mono-tabular uppercase tracking-wider text-indigo-500 font-bold">
                  All Clues Submitted
                </div>
                <div className="text-base font-semibold">
                  {isHost
                    ? "Open secret voting, or wait until everyone agrees to vote."
                    : "Discuss clues below — if everyone agrees to vote, voting opens immediately."}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {view.isAlive && (
                  <button
                    type="button"
                    onClick={() => sendAction("ready_to_vote")}
                    className={`px-4 py-2 rounded-xl text-sm font-semibold border transition-colors ${
                      view.readyToVoteIds.includes(room.selfId)
                        ? "border-emerald-500 bg-emerald-500/15 text-emerald-600 dark:text-emerald-300"
                        : "border-[var(--border)] bg-[var(--surface-2)] text-[var(--ink)] hover:border-indigo-500/60"
                    }`}
                  >
                    {view.readyToVoteIds.includes(room.selfId) ? "✓ Ready to Vote" : "Agree to Vote"} (
                    {view.readyToVoteIds.length}/{view.aliveIds.length})
                  </button>
                )}
                {isHost && (
                  <button
                    type="button"
                    onClick={() => sendAction("start_voting")}
                    className="ctp-btn-primary sm:w-auto w-full shrink-0"
                  >
                    <Vote className="w-4 h-4" />
                    <span>Start Voting</span>
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Evidence Board */}
              <div className="lg:col-span-6 space-y-4">
                <div className="ctp-card space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-base font-semibold flex items-center gap-2">
                      <Pin className="w-4 h-4 text-rose-500" /> Evidence Collected
                    </h3>
                    {view.role === "crew" && view.secretWord && (
                      <span className="text-xs font-mono-tabular border border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300 rounded-lg px-2.5 py-1 font-semibold">
                        Word: {view.secretWord}
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {view.clues.map((c) => {
                      const accent = playerAccentMap[c.playerId] ?? "#6366f1";
                      return (
                        <div
                          key={c.id}
                          style={{ borderLeftWidth: "3px", borderLeftColor: accent }}
                          className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2"
                        >
                          <div className="text-xs text-[var(--muted)] truncate">{c.nickname}</div>
                          <div className="text-sm font-semibold break-words">{c.word}</div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Suspicion Meter */}
              <div className="lg:col-span-6 space-y-4">
                {view.isAlive && (
                  <div className="ctp-card space-y-3">
                    <div className="text-sm font-semibold">Suspicion Meter (Point Fingers)</div>
                    <div className="space-y-2">
                      {room.players
                        .filter((p) => view.aliveIds.includes(p.id) && p.id !== room.selfId)
                        .map((p) => {
                          const marked = view.suspectMarkers[room.selfId] === p.id;
                          const count = suspectCounts[p.id] ?? 0;
                          const pct = Math.min(100, Math.round((count / Math.max(1, view.aliveCount - 1)) * 100));
                          return (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => sendAction("toggle_suspect", { targetId: p.id })}
                              className={`w-full min-h-[44px] px-3.5 py-2 rounded-xl border text-left space-y-1.5 transition-[border-color] duration-150 ${
                                marked
                                  ? "border-rose-500 bg-rose-500/10"
                                  : "border-[var(--border)] bg-[var(--bg)] hover:border-[var(--text)]"
                              }`}
                            >
                              <div className="flex items-center justify-between text-sm font-medium">
                                <span className="flex items-center gap-2 min-w-0">
                                  <PlayerAvatar
                                    avatarId={p.avatarId}
                                    initials={p.initials}
                                    size="xs"
                                  />
                                  <span className="truncate">{p.nickname}</span>
                                </span>
                                <span className="font-mono-tabular text-xs text-rose-500 font-semibold shrink-0 ml-2">
                                  {count} suspect{count === 1 ? "" : "s"}
                                </span>
                              </div>
                              <div className="h-1.5 rounded-full bg-[var(--surface)] overflow-hidden">
                                <div
                                  className="h-full bg-rose-500 transition-all duration-200"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </button>
                          );
                        })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {view.phase === "VOTING" && (
          <div className="max-w-lg w-full mx-auto space-y-5">
            <div className="text-center space-y-1">
              <p className="text-sm text-[var(--muted)]">
                {view.isRevote
                  ? "Tie-breaker revote! Choose among tied suspects or Skip."
                  : "Cast your secret ballot, then lock your vote."}
              </p>
              <p className="text-xs font-mono-tabular text-indigo-500 font-semibold">
                Ballots Locked: {view.lockedVoteIds.length}/{view.aliveCount}
              </p>
            </div>

            {view.isAlive ? (
              <>
                <div className="space-y-2.5">
                  {room.players
                    .filter((p) => {
                      if (!view.aliveIds.includes(p.id) || p.id === room.selfId) return false;
                      if (view.isRevote) return view.revoteCandidates.includes(p.id);
                      return true;
                    })
                    .map((p) => {
                      const active = selectedVote === p.id;
                      const accent = playerAccentMap[p.id] ?? "#6366f1";
                      return (
                        <button
                          key={p.id}
                          type="button"
                          disabled={view.myVoteLocked}
                          onClick={() => handleVoteSelect(p.id)}
                          className={`w-full min-h-[52px] px-4 rounded-xl border flex items-center justify-between text-sm font-medium transition-[border-color] duration-150 ${
                            active
                              ? "border-2 border-rose-500 bg-rose-500/10 font-semibold"
                              : "border-[var(--border)] bg-[var(--bg)] hover:border-[var(--text)]"
                          } disabled:opacity-70`}
                        >
                          <span className="flex items-center gap-2.5">
                            <PlayerAvatar
                              avatarId={p.avatarId}
                              initials={p.initials}
                              size="sm"
                            />
                            {p.nickname}
                          </span>
                          {active && <Check className="w-4 h-4 text-rose-500" />}
                        </button>
                      );
                    })}

                  <button
                    type="button"
                    disabled={view.myVoteLocked}
                    onClick={() => handleVoteSelect("skip")}
                    className={`w-full min-h-[48px] px-4 rounded-xl border border-dashed flex items-center justify-between text-sm font-medium transition-colors ${
                      selectedVote === "skip"
                        ? "border-2 border-[var(--text)] bg-[var(--surface)] font-semibold"
                        : "border-[var(--border)] bg-[var(--bg)] hover:border-[var(--text)]"
                    } disabled:opacity-70`}
                  >
                    <span>Skip Vote</span>
                    {selectedVote === "skip" && <Check className="w-4 h-4" />}
                  </button>
                </div>

                <button
                  type="button"
                  disabled={!selectedVote || view.myVoteLocked}
                  onClick={handleLockVote}
                  className="ctp-btn-primary w-full"
                >
                  <Lock className="w-4 h-4" />
                  <span>{view.myVoteLocked ? "Vote Locked" : "Lock Vote"}</span>
                </button>
              </>
            ) : (
              <div className="ctp-card text-center text-sm text-[var(--muted)]">
                Waiting for active players to cast ballots...
              </div>
            )}
          </div>
        )}

        {view.phase === "VOTE_REVEAL" && (
          <div className="max-w-xl w-full mx-auto space-y-5">
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.3, ease: "easeOut" }}
              className="relative overflow-hidden rounded-2xl border-2 border-indigo-500/40 bg-gradient-to-b from-indigo-500/12 via-[var(--surface)] to-rose-500/10 p-6 space-y-5 shadow-[0_0_35px_rgba(99,102,241,0.16)]"
            >
              {/* Dramatic sweeping verdict scan */}
              <motion.div
                aria-hidden="true"
                animate={{ x: ["-100%", "200%"] }}
                transition={{ duration: 2.2, repeat: Infinity, ease: "easeInOut" }}
                className="pointer-events-none absolute top-0 left-0 h-0.5 w-1/2 bg-gradient-to-r from-transparent via-rose-500 to-transparent"
              />

              <div className="flex items-center justify-center gap-2 text-xs font-mono-tabular uppercase tracking-[0.2em] text-indigo-500 font-bold">
                <Vote className="w-4 h-4 animate-pulse" />
                <span>Counting Secret Ballots</span>
              </div>

              <div className="space-y-2">
                {visibleVotes.map((v, i) => {
                  const voter = playerById.get(v.voterId);
                  const target = v.targetId === "skip" ? null : playerById.get(v.targetId);
                  return (
                    <motion.div
                      key={v.voterId}
                      initial={{ opacity: 0, y: -14, scale: 0.94 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      transition={{
                        delay: Math.min(i * 0.05, 0.2),
                        type: "spring",
                        stiffness: 340,
                        damping: 22,
                      }}
                      className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl border border-[var(--border)] bg-[var(--bg)] text-sm"
                    >
                      <span className="flex items-center gap-2 font-medium min-w-0">
                        {voter && (
                          <PlayerAvatar
                            avatarId={voter.avatarId}
                            initials={voter.initials}
                            size="xs"
                          />
                        )}
                        <span className="truncate">{v.voterName}</span>
                      </span>
                      <span className="text-xs font-mono-tabular text-[var(--muted)] shrink-0">
                        voted →
                      </span>
                      <span className="flex items-center gap-2 font-bold text-rose-500 shrink-0">
                        {target && (
                          <PlayerAvatar
                            avatarId={target.avatarId}
                            initials={target.initials}
                            size="xs"
                          />
                        )}
                        <span>{v.targetName}</span>
                      </span>
                    </motion.div>
                  );
                })}
              </div>

              {voteTally.size > 0 && (
                <div className="pt-4 border-t border-[var(--border)] space-y-3">
                  {(() => {
                    const maxCount = Math.max(...Array.from(voteTally.values()));
                    return Array.from(voteTally.entries()).map(([tid, count]) => {
                      const candidate = tid === "skip" ? null : playerById.get(tid);
                      const label = tid === "skip" ? "Skip" : candidate?.nickname ?? "Player";
                      const isLeading = count === maxCount && count > 0;
                      const pct = Math.round(
                        (count / Math.max(1, view.voteRevealEntries.length)) * 100
                      );
                      return (
                        <div key={tid} className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs font-mono-tabular">
                            <span className="flex items-center gap-2">
                              {candidate && (
                                <PlayerAvatar
                                  avatarId={candidate.avatarId}
                                  initials={candidate.initials}
                                  size="xs"
                                />
                              )}
                              <span className={isLeading ? "font-bold text-[var(--text)]" : ""}>
                                {label}
                              </span>
                              {isLeading && tid !== "skip" && (
                                <span className="px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-500 text-[10px] font-bold uppercase tracking-wider">
                                  Most Votes
                                </span>
                              )}
                            </span>
                            <span className="font-bold text-sm">{count}</span>
                          </div>
                          <div className="h-2.5 rounded-full bg-[var(--bg)] border border-[var(--border)] overflow-hidden">
                            <motion.div
                              initial={{ width: 0 }}
                              animate={{ width: `${pct}%` }}
                              transition={{ duration: 0.35, ease: "easeOut" }}
                              className={`h-full ${
                                isLeading && tid !== "skip" ? "bg-rose-500" : "bg-indigo-500"
                              }`}
                            />
                          </div>
                        </div>
                      );
                    });
                  })()}
                </div>
              )}
            </motion.div>
          </div>
        )}

        {view.phase === "IMPOSTER_GUESS" && (() => {
          const caught = view.guessingImposterId
            ? playerById.get(view.guessingImposterId)
            : null;
          return (
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: "spring", stiffness: 280, damping: 20 }}
              className="relative overflow-hidden max-w-md w-full mx-auto rounded-2xl border-2 border-rose-500 bg-gradient-to-b from-rose-500/18 via-[var(--surface)] to-orange-500/10 p-6 text-center space-y-4 shadow-[0_0_45px_rgba(244,63,94,0.28)]"
            >
              {/* Expanding reveal pulse */}
              <motion.span
                aria-hidden="true"
                initial={{ scale: 0.4, opacity: 0.85 }}
                animate={{ scale: 2.2, opacity: 0 }}
                transition={{ duration: 0.85, ease: "easeOut" }}
                className="pointer-events-none absolute left-1/2 top-14 -translate-x-1/2 w-24 h-24 rounded-full border-2 border-rose-500"
              />

              <motion.div
                initial={{ scale: 1.75, rotate: -6, opacity: 0 }}
                animate={{ scale: 1, rotate: -1.5, opacity: 1 }}
                transition={{ delay: 0.1, type: "spring", stiffness: 360, damping: 18 }}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-500 text-white text-xs font-mono-tabular font-black uppercase tracking-[0.2em]"
              >
                <UserX className="w-3.5 h-3.5" />
                Imposter Unmasked
              </motion.div>

              {caught && (
                <div className="flex flex-col items-center gap-2 pt-1">
                  <div className="relative p-1 rounded-full border-2 border-rose-500/60">
                    <PlayerAvatar
                      avatarId={caught.avatarId}
                      initials={caught.initials}
                      size="lg"
                    />
                  </div>
                  <div className="text-sm font-bold text-rose-500">
                    {caught.nickname} was the Imposter!
                  </div>
                </div>
              )}

              <h3 className="text-2xl font-bold tracking-tight">Caught Red-Handed!</h3>

              {room.selfId === view.guessingImposterId ? (
                <>
                  <p className="text-sm text-[var(--muted)]">
                    One last shot: guess the secret word to steal the round!
                  </p>
                  <form onSubmit={handleGuessSubmit} className="space-y-3">
                    <input
                      type="text"
                      value={guessInput}
                      onChange={(e) => setGuessInput(e.target.value)}
                      placeholder="Type the secret word..."
                      autoFocus
                      className="ctp-input w-full"
                    />
                    {guessError && (
                      <p className="text-sm text-rose-500" role="alert">
                        {guessError}
                      </p>
                    )}
                    <button
                      type="submit"
                      disabled={!guessInput.trim()}
                      className="ctp-btn-primary w-full"
                    >
                      Submit Final Guess
                    </button>
                  </form>
                </>
              ) : (
                <p className="text-sm text-[var(--muted)]">
                  {caught?.nickname ?? "The caught imposter"} has 20 seconds to guess the secret word...
                </p>
              )}
            </motion.div>
          );
        })()}

        {view.phase === "ROUND_RESULT" && (
          <div className="max-w-2xl w-full mx-auto space-y-5">
            <motion.div
              initial={{ scale: 0.92, opacity: 0, y: 10 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              transition={{ type: "spring", stiffness: 280, damping: 22 }}
              className={`relative overflow-hidden rounded-2xl border-2 p-7 text-center space-y-2.5 ${
                view.roundWinner === "crew"
                  ? "border-emerald-500 bg-gradient-to-b from-emerald-500/20 to-teal-500/10 shadow-[0_0_40px_rgba(16,185,129,0.22)]"
                  : "border-rose-500 bg-gradient-to-b from-rose-500/20 to-orange-500/10 shadow-[0_0_40px_rgba(244,63,94,0.22)]"
              }`}
            >
              <motion.div
                initial={{ y: -8, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ delay: 0.08 }}
                className={`inline-flex items-center gap-1.5 text-xs uppercase tracking-[0.2em] font-bold px-3 py-1 rounded-full ${
                  view.roundWinner === "crew"
                    ? "bg-emerald-500/20 text-emerald-700 dark:text-emerald-300"
                    : "bg-rose-500/20 text-rose-700 dark:text-rose-300"
                }`}
              >
                <Sparkles className="w-3.5 h-3.5" />
                {view.roundWinner === "crew" ? "Crew Wins Round" : "Imposters Win Round"}
              </motion.div>
              <motion.div
                initial={{ scale: 0.84, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ delay: 0.14, type: "spring", stiffness: 300, damping: 20 }}
                className="text-3xl font-bold tracking-tight"
              >
                Secret Word: {view.secretWord}
              </motion.div>
              {view.roundWinReason && (
                <p className="text-sm text-[var(--muted)]">{view.roundWinReason}</p>
              )}
            </motion.div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {room.players
                .filter((p) => !p.spectator)
                .map((p, idx) => {
                  const isImp = view.revealedImposterIds.includes(p.id);
                  const pts = view.roundPointsDelta?.[p.id] ?? 0;
                  return (
                    <motion.div
                      key={p.id}
                      initial={{ opacity: 0, y: 12, scale: 0.96 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      transition={{
                        delay: 0.12 + idx * 0.07,
                        duration: 0.28,
                        ease: "easeOut",
                      }}
                      className={`ctp-card-solid p-4 flex items-center justify-between gap-3 border-2 ${
                        isImp
                          ? "border-rose-500 bg-rose-500/5"
                          : "border-emerald-500/40"
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <PlayerAvatar
                          avatarId={p.avatarId}
                          initials={p.initials}
                          size="md"
                        />
                        <div className="min-w-0">
                          <div className="text-sm font-semibold truncate">{p.nickname}</div>
                          <div
                            className={`text-xs font-bold uppercase tracking-wider ${
                              isImp ? "text-rose-500" : "text-emerald-500"
                            }`}
                          >
                            {isImp ? "The Imposter" : "Crew"}
                          </div>
                        </div>
                      </div>
                      <span className="font-mono-tabular text-sm font-bold shrink-0">
                        +{pts} pts
                      </span>
                    </motion.div>
                  );
                })}
            </div>

            {isHost ? (
              <button
                type="button"
                onClick={() => sendAction("next_round")}
                className="ctp-btn-primary w-full"
              >
                {view.round >= view.totalRounds ? "Show Final Results" : "Next Round"}
              </button>
            ) : (
              <div className="ctp-card text-center text-sm text-[var(--muted)]">
                Waiting for host to start the next round...
              </div>
            )}
          </div>
        )}
      </main>

      {/* Player Chips Along Bottom */}
      <footer className="border-t border-[var(--border)] pt-4">
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
          {room.players.map((p) => {
            const isActive = view.phase === "CLUES" && view.activePlayerId === p.id;
            const sus = suspectCounts[p.id] ?? 0;
            const badge = isActive
              ? "Active turn"
              : sus > 0 && view.phase === "DISCUSSION"
              ? `${sus} suspect`
              : undefined;
            return (
              <PlayerChip
                key={p.id}
                player={p}
                isSelf={p.id === room.selfId}
                score={view.scores[p.id] ?? 0}
                eliminated={view.ejectedIds.includes(p.id)}
                statusIcon={
                  (view.phase === "ROLE_REVEAL" && p.id === room.selfId && view.hasSeenRole) ||
                  (view.phase === "VOTING" && view.lockedVoteIds.includes(p.id))
                    ? "check"
                    : null
                }
                extraBadge={badge}
              />
            );
          })}
        </div>
      </footer>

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
