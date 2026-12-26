import { Suspense, useEffect, useMemo, useState, type FormEvent } from "react";
import { motion } from "framer-motion";
import { useNavigate } from "react-router-dom";
import { QRCodeSVG } from "qrcode.react";
import {
  Check,
  ChevronDown,
  Copy,
  HelpCircle,
  Link as LinkIcon,
  LogOut,
  Play,
  RotateCcw,
  Send,
  Share2,
  Smile,
} from "lucide-react";
import type { RoomSnapshot } from "@ctp/shared";
import { useSocket } from "../context/SocketContext";
import { useTheme } from "../context/ThemeContext";
import { useToast } from "../components/Toast";
import { PlayerChip } from "../components/PlayerChip";
import { AvatarPicker } from "../components/AvatarPicker";
import { Scoreboard } from "../components/Scoreboard";
import { HowToPlayModal } from "../components/HowToPlayModal";
import { HelixLoader } from "../components/HelixLoader";
import { SchemaSettingsPanel } from "../components/SettingsPanel";
import { ReactionBar } from "../components/ReactionBar";
import { ResultsPodium } from "../components/ResultsPodium";
import { Confetti } from "../components/Confetti";
import { LiveGameChat } from "../components/LiveGameChat";
import { RoomSocialDock } from "../components/RoomSocialDock";
import { getClientGame } from "../registry";
import { copyToClipboard } from "../utils/clipboard";
import { useSound } from "../context/SoundContext";
import { DefaultCommentIcon } from "../components/ReactionStageOverlay";
import { getCommentTheme, matchDefaultComment } from "../utils/defaultComments";

interface RoomWorkspaceProps {
  room: RoomSnapshot;
}

export function RoomWorkspace({ room }: RoomWorkspaceProps) {
  const navigate = useNavigate();
  const { theme } = useTheme();
  const { showToast } = useToast();
  const { playSound } = useSound();
  const {
    selectGame,
    updateSettings,
    updateAvatar,
    kickPlayer,
    startGame,
    playAgain,
    backToLobby,
    leaveRoom,
    sendChat,
    sendReaction,
    sendGameAction,
    getServerNow,
  } = useSocket();

  const [howToOpen, setHowToOpen] = useState(false);
  const [chatInput, setChatInput] = useState("");
  const [copiedType, setCopiedType] = useState<"code" | "link" | null>(null);
  const [changeGameMode, setChangeGameMode] = useState(false);
  const [switchGameOpen, setSwitchGameOpen] = useState(false);
  const [avatarPickerOpen, setAvatarPickerOpen] = useState(false);
  const [hostTransferSecs, setHostTransferSecs] = useState<number | null>(null);

  const self = room.players.find((p) => p.id === room.selfId);
  const isHost = Boolean(self?.isHost);
  const currentGame =
    room.availableGames.find((g) => g.id === room.selectedGameId) ?? room.availableGames[0];
  const clientMod = getClientGame(room.selectedGameId);

  const inviteUrl = `${window.location.origin}/r/${room.code}`;
  const canWebShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

  useEffect(() => {
    if (!room.hostTransferDeadline) {
      setHostTransferSecs(null);
      return;
    }
    const update = () => {
      const secs = Math.max(0, Math.ceil((room.hostTransferDeadline! - getServerNow()) / 1000));
      setHostTransferSecs(secs);
    };
    update();
    const id = window.setInterval(update, 500);
    return () => window.clearInterval(id);
  }, [room.hostTransferDeadline, getServerNow]);

  const connectedPlayers = useMemo(
    () => room.players.filter((p) => p.connected),
    [room.players]
  );

  const startDisabledReason = useMemo(() => {
    if (!currentGame.implemented) {
      return `${currentGame.name} is unavailable.`;
    }
    if (
      (currentGame.id === "imposter" ||
        currentGame.id === "trivia-blitz" ||
        currentGame.id === "guess-the-logo" ||
        currentGame.id === "emoji-decoder") &&
      Array.isArray(room.settings.categories) &&
      room.settings.categories.length === 0
    ) {
      return "Select at least 1 category to start.";
    }
    if (connectedPlayers.length < currentGame.minPlayers) {
      return `Need at least ${currentGame.minPlayers} players to start (${connectedPlayers.length}/${currentGame.minPlayers}).`;
    }
    if (connectedPlayers.length > currentGame.maxPlayers) {
      return `Maximum ${currentGame.maxPlayers} players allowed.`;
    }
    return null;
  }, [connectedPlayers.length, currentGame, room.settings.categories]);

  const copyText = async (value: string, type: "code" | "link") => {
    const ok = await copyToClipboard(value);
    if (ok) {
      setCopiedType(type);
      showToast(type === "code" ? "Room code copied" : "Invite link copied", "success");
      window.setTimeout(() => setCopiedType(null), 1600);
    } else {
      showToast("Copy failed", "error");
    }
  };

  const handleShare = async () => {
    if (!canWebShare) return;
    try {
      await navigator.share({
        title: `${currentGame.name} — Join Room ${room.code}`,
        text: `Join my ${currentGame.name} room with code ${room.code}`,
        url: inviteUrl,
      });
    } catch {
      // User cancelled share dialog
    }
  };

  const handleLeave = async () => {
    await leaveRoom();
    navigate("/");
  };

  const handleChatSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const text = chatInput.trim();
    if (!text) return;
    const res = await sendChat(text);
    if (!res.ok) {
      showToast(res.error, "error");
      return;
    }
    const matched = matchDefaultComment(text);
    if (matched) {
      const commentTheme = getCommentTheme(matched);
      playSound(commentTheme.sound);
      sendReaction(matched);
    }
    setChatInput("");
  };

  const handleStart = async () => {
    const res = await startGame();
    if (!res.ok) {
      showToast(res.error, "error");
    }
  };

  const SettingsComponent = clientMod?.SettingsPanel ?? SchemaSettingsPanel;

  if (room.status === "PLAYING" && clientMod) {
    const PlayScreen = clientMod.PlayScreen;
    return (
      <div className="space-y-2">
        <div className="ctp-container pt-2 flex flex-wrap items-center justify-between gap-2">
          <div className="text-[11px] font-mono text-[var(--muted)]">
            Room <span className="font-bold text-[var(--text)]">{room.code}</span> · {currentGame.name}
          </div>
          <RoomSocialDock
            roomCode={room.code}
            gameId={currentGame.id}
            gameName={currentGame.name}
            compact
          />
        </div>
        <Suspense
          fallback={
            <div className="ctp-container py-12">
              <div className="ctp-card py-8 flex flex-col items-center gap-3 text-center text-sm text-[var(--muted)]">
                <HelixLoader />
                <span>Loading {currentGame.name}...</span>
              </div>
            </div>
          }
        >
          <PlayScreen room={room} sendAction={sendGameAction} />
        </Suspense>
        <LiveGameChat room={room} />
      </div>
    );
  }

  if (room.status === "RESULTS" && room.lastResult) {
    const ResultsScreen = clientMod?.ResultsScreen;
    const isWinner = room.lastResult.rankings.some(
      (r) => r.playerId === room.selfId && r.isWinner
    );
    return (
      <div className="ctp-container py-8 space-y-8">
        <Confetti active={isWinner} />
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border)] pb-4">
          <div>
            <p className="text-xs font-mono-tabular uppercase tracking-wider text-[var(--muted)]">
              Room {room.code} · Final Results
            </p>
            <h1 className="text-2xl font-semibold tracking-tight">{currentGame.name}</h1>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <RoomSocialDock
              roomCode={room.code}
              gameId={currentGame.id}
              gameName={currentGame.name}
              compact
            />
            <button type="button" onClick={handleLeave} className="ctp-btn-secondary">
              <LogOut className="w-4 h-4" />
              <span>Leave</span>
            </button>
          </div>
        </div>

        {ResultsScreen ? (
          <Suspense
            fallback={
              <div className="ctp-card py-6 flex flex-col items-center gap-3 text-sm text-[var(--muted)]">
                <HelixLoader />
                <span>Loading results...</span>
              </div>
            }
          >
            <ResultsScreen room={room} result={room.lastResult} />
          </Suspense>
        ) : (
          <ResultsPodium result={room.lastResult} selfId={room.selfId} players={room.players} />
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 space-y-4">
            {isHost ? (
              <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-mono-tabular uppercase tracking-wider font-semibold text-[var(--muted)]">
                    Host Controls
                  </span>
                </div>
                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await playAgain();
                      if (!res.ok) showToast(res.error, "error");
                    }}
                    className="ctp-btn-primary !bg-gradient-to-r from-sky-500 to-cyan-500 !text-white !border-0 px-6 shadow-md shadow-sky-500/20"
                  >
                    <RotateCcw className="w-4 h-4" />
                    <span>Play Again</span>
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await backToLobby();
                      if (!res.ok) showToast(res.error, "error");
                    }}
                    className="ctp-btn-secondary px-5"
                  >
                    Back to Lobby
                  </button>
                  {room.availableGames.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setChangeGameMode((v) => !v)}
                      className="ctp-btn-secondary px-5"
                    >
                      Change Game
                    </button>
                  )}
                </div>
                {changeGameMode && room.availableGames.length > 1 && (
                  <div className="pt-3 border-t border-[var(--border)] flex flex-wrap gap-2">
                    {room.availableGames.map((g) => (
                      <button
                        key={g.id}
                        type="button"
                        onClick={async () => {
                          const res = await selectGame(g.id);
                          if (!res.ok) showToast(res.error, "error");
                          setChangeGameMode(false);
                        }}
                        className="ctp-btn-secondary"
                      >
                        {g.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 flex items-center gap-3 text-sm text-[var(--muted)]">
                <HelixLoader className="shrink-0 scale-75" />
                <span>Waiting for host to hit Play Again, switch games, or return to the lobby.</span>
              </div>
            )}
            <ReactionBar />
          </div>
          <div className="lg:col-span-5">
            <Scoreboard
              entries={room.sessionScores}
              selfId={room.selfId}
              title="Session Scoreboard"
            />
          </div>
        </div>
        <LiveGameChat room={room} />
      </div>
    );
  }

  // LOBBY — Two clean columns on desktop, stacked on mobile
  return (
    <div className="ctp-container py-6 space-y-6">
      {/* Top Bar: Large Room Code + Copy/Share/QR + Actions */}
      <div className="ctp-card p-6 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="flex flex-wrap items-center gap-5">
          <div
            className="p-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] shrink-0"
            title="Scan to join room"
          >
            <QRCodeSVG
              value={inviteUrl}
              size={72}
              bgColor="transparent"
              fgColor={theme === "dark" ? "#fafafa" : "#111111"}
              level="M"
            />
          </div>

          <div className="space-y-2 min-w-0">
            <div className="text-xs uppercase tracking-wider text-[var(--muted)] font-semibold">
              Room Code
            </div>
            <div
              data-testid="room-code-display"
              className="fx-keycap"
              role="img"
              aria-label={room.code}
            >
              {room.code.split("").map((ch, i) => (
                <b key={i} aria-hidden="true" style={{ ["--i" as string]: i }}>
                  {ch}
                </b>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => copyText(room.code, "code")}
                className="btn fx-50 !min-h-[42px] !px-3.5 !py-2 !rounded-xl !border-[var(--border)] hover:!border-[var(--bink)] !text-xs sm:!text-sm !normal-case !tracking-normal font-medium"
              >
                <span className="btn-label">
                  {copiedType === "code" ? (
                    <Check className="w-4 h-4" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                  <span>Copy Code</span>
                </span>
              </button>
              <button
                type="button"
                onClick={() => copyText(inviteUrl, "link")}
                className="btn fx-50 !min-h-[42px] !px-3.5 !py-2 !rounded-xl !border-[var(--border)] hover:!border-[var(--bink)] !text-xs sm:!text-sm !normal-case !tracking-normal font-medium"
              >
                <span className="btn-label">
                  {copiedType === "link" ? (
                    <Check className="w-4 h-4" />
                  ) : (
                    <LinkIcon className="w-4 h-4" />
                  )}
                  <span>Copy Link</span>
                </span>
              </button>
              {canWebShare && (
                <button
                  type="button"
                  onClick={handleShare}
                  className="btn fx-50 !min-h-[42px] !px-3.5 !py-2 !rounded-xl !border-[var(--border)] hover:!border-[var(--bink)] !text-xs sm:!text-sm !normal-case !tracking-normal font-medium"
                >
                  <span className="btn-label">
                    <Share2 className="w-4 h-4" />
                    <span>Share</span>
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <RoomSocialDock
            roomCode={room.code}
            gameId={currentGame.id}
            gameName={currentGame.name}
          />
          <button
            type="button"
            onClick={() => setHowToOpen(true)}
            className="btn fx-50 !min-h-[42px] !px-3.5 !py-2 !rounded-xl !border-[var(--border)] hover:!border-[var(--bink)] !text-xs sm:!text-sm !normal-case !tracking-normal font-medium"
          >
            <span className="btn-label">
              <HelpCircle className="w-4 h-4" />
              <span>How to Play</span>
            </span>
          </button>
          <button
            type="button"
            onClick={handleLeave}
            className="btn fx-50 !min-h-[42px] !px-3.5 !py-2 !rounded-xl !border-[var(--border)] hover:!border-[var(--bink)] !text-xs sm:!text-sm !normal-case !tracking-normal font-medium"
          >
            <span className="btn-label">
              <LogOut className="w-4 h-4" />
              <span>Leave</span>
            </span>
          </button>
        </div>
      </div>

      {hostTransferSecs !== null && (
        <div
          role="status"
          className="ctp-card-solid px-4 py-3 text-sm flex items-center justify-between border-dashed"
        >
          <span>Host disconnected. Ownership transfers automatically if they do not return.</span>
          <span className="font-mono-tabular font-bold">{hostTransferSecs}s</span>
        </div>
      )}

      {/* Two-column Lobby Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Players + Chat + Session Scoreboard */}
        <div className="lg:col-span-5 min-w-0 space-y-6">
          <div className="ctp-card space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              {(() => {
                const configuredMax = Number(room.settings.maxPlayers);
                const maxSlots =
                  Number.isInteger(configuredMax) &&
                  configuredMax >= currentGame.minPlayers &&
                  configuredMax <= currentGame.maxPlayers
                    ? configuredMax
                    : currentGame.maxPlayers;
                return (
                  <h2 className="text-base font-semibold">
                    Players ({room.players.length}/{maxSlots})
                  </h2>
                );
              })()}
              <div className="flex items-center gap-2">
                {self && (
                  <button
                    type="button"
                    onClick={() => setAvatarPickerOpen((v) => !v)}
                    className="ctp-btn-secondary min-h-[38px] px-3 py-1.5 text-xs"
                  >
                    <Smile className="w-3.5 h-3.5" />
                    <span>{avatarPickerOpen ? "Close" : "Avatar"}</span>
                  </button>
                )}
              </div>
            </div>

            {avatarPickerOpen && self && (
              <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 space-y-2">
                <div className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
                  Switch Your Avatar
                </div>
                <AvatarPicker
                  value={self.avatarId ?? "initials"}
                  initialsPreview={self.initials}
                  compact
                  onChange={async (id) => {
                    const res = await updateAvatar(id);
                    if (!res.ok) {
                      showToast(res.error, "error");
                    } else {
                      setAvatarPickerOpen(false);
                    }
                  }}
                />
              </div>
            )}

            <div className="space-y-2" data-testid="lobby-player-list">
              {room.players.map((player) => (
                <PlayerChip
                  key={player.id}
                  player={player}
                  isSelf={player.id === room.selfId}
                  canKick={isHost && player.id !== room.selfId}
                  onKick={async () => {
                    const res = await kickPlayer(player.id);
                    if (!res.ok) showToast(res.error, "error");
                  }}
                />
              ))}
              {(() => {
                const configuredMax = Number(room.settings.maxPlayers);
                const maxSlots =
                  Number.isInteger(configuredMax) &&
                  configuredMax >= currentGame.minPlayers &&
                  configuredMax <= currentGame.maxPlayers
                    ? configuredMax
                    : 0;
                const openCount = Math.max(0, maxSlots - room.players.length);
                return Array.from({ length: openCount }).map((_, idx) => (
                  <div
                    key={`open-slot-${idx}`}
                    data-testid="lobby-open-slot"
                    className="px-3.5 py-2.5 rounded-xl border border-dashed border-[var(--border)] bg-[var(--bg)]/60 text-xs text-[var(--muted)] flex items-center justify-between"
                  >
                    <span>Open Player Slot #{room.players.length + idx + 1}</span>
                    <span className="font-mono-tabular">Waiting…</span>
                  </div>
                ));
              })()}
            </div>
          </div>

          <div className="ctp-card space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">Lobby Chat</h3>
            </div>
            <div className="h-32 overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 space-y-1.5 text-sm">
              {room.chat.length === 0 ? (
                <p className="text-xs text-[var(--muted)]">Say hello while everyone joins.</p>
              ) : (
                room.chat.map((m) => {
                  const matched = matchDefaultComment(m.text);
                  const commentTheme = matched ? getCommentTheme(matched) : null;
                  return (
                    <div key={m.id} className="leading-snug flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold">{m.nickname}:</span>
                      {commentTheme ? (
                        <motion.span
                          initial={{ scale: 0.78, opacity: 0.6 }}
                          animate={{ scale: [0.85, 1.08, 1], opacity: 1 }}
                          transition={{ duration: 0.35, ease: "easeOut" }}
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-xs font-bold ${commentTheme.chatBadgeClasses}`}
                        >
                          <DefaultCommentIcon label={commentTheme.label} className="w-3 h-3" />
                          <span>{m.text}</span>
                        </motion.span>
                      ) : (
                        <span className="break-words">{m.text}</span>
                      )}
                    </div>
                  );
                })
              )}
            </div>
            <form onSubmit={handleChatSubmit} className="flex gap-2">
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                maxLength={200}
                placeholder="Type a message..."
                aria-label="Chat message"
                className="ctp-input flex-1 min-w-0"
              />
              <button
                type="submit"
                disabled={!chatInput.trim()}
                className="ctp-btn-primary shrink-0"
              >
                <Send className="w-4 h-4" />
                <span>Send</span>
              </button>
            </form>
            <ReactionBar />
          </div>

          <Scoreboard
            entries={room.sessionScores}
            selfId={room.selfId}
            title="Session Scoreboard"
          />
        </div>

        {/* Right Column: Game Info + Start + Settings */}
        <div className="lg:col-span-7 min-w-0 space-y-6">
          <div className="ctp-card space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="text-xs uppercase tracking-wider text-[var(--muted)] font-semibold">
                  Selected Game
                </div>
                <h2 className="text-2xl font-semibold tracking-tight mt-0.5">
                  {currentGame.name}
                </h2>
                <p className="text-sm text-[var(--muted)] mt-1">{currentGame.description}</p>
              </div>
              <span className="text-xs font-mono-tabular px-3 py-1.5 rounded-xl border border-[var(--border)] bg-[var(--bg)]">
                {currentGame.minPlayers}-{currentGame.maxPlayers} players
              </span>
            </div>

            {isHost && room.availableGames.length > 1 && (
              <div className="pt-3 border-t border-[var(--border)]">
                <div
                  className={`spring-switch-card ${
                    switchGameOpen ? "expanded" : ""
                  } rounded-xl border border-[var(--border)] bg-[var(--bg)]`}
                >
                  <button
                    type="button"
                    aria-expanded={switchGameOpen}
                    onClick={() => setSwitchGameOpen((o) => !o)}
                    className="w-full h-[62px] px-3.5 flex items-center justify-between gap-3 text-left cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                        Switch Game (Host)
                      </div>
                      <div className="text-sm font-medium truncate">
                        {currentGame.name} ({currentGame.minPlayers}-{currentGame.maxPlayers} players)
                      </div>
                    </div>
                    <ChevronDown
                      className={`w-4 h-4 text-[var(--muted)] shrink-0 transition-transform duration-300 ${
                        switchGameOpen ? "rotate-180" : ""
                      }`}
                    />
                  </button>
                  <div className="h-[154px] overflow-y-auto border-t border-[var(--border)] p-1.5 space-y-1">
                    {room.availableGames.map((g) => {
                      const active = g.id === room.selectedGameId;
                      return (
                        <button
                          key={g.id}
                          type="button"
                          onClick={async () => {
                            setSwitchGameOpen(false);
                            if (g.id === room.selectedGameId) return;
                            const res = await selectGame(g.id);
                            if (!res.ok) showToast(res.error, "error");
                          }}
                          className={`w-full px-3 py-2 rounded-lg text-xs flex items-center justify-between gap-2 transition-colors ${
                            active
                              ? "bg-[var(--surface)] text-[var(--text)] font-semibold"
                              : "text-[var(--muted)] hover:bg-[var(--surface)] hover:text-[var(--text)]"
                          }`}
                        >
                          <span className="truncate">
                            {g.name} ({g.minPlayers}-{g.maxPlayers} players)
                          </span>
                          {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {isHost ? (
              <div className="space-y-2 pt-2 border-t border-[var(--border)]">
                <button
                  type="button"
                  disabled={Boolean(startDisabledReason)}
                  onClick={handleStart}
                  className="btn fx-26 w-full !rounded-xl"
                >
                  <span className="btn-label">
                    <Play className="w-4 h-4" />
                    <span>Start {currentGame.name}</span>
                  </span>
                </button>
                {startDisabledReason && (
                  <p
                    className="text-xs text-center text-[var(--muted)]"
                    data-testid="start-disabled-reason"
                  >
                    {startDisabledReason}
                  </p>
                )}
              </div>
            ) : (
              <div className="pt-2 border-t border-[var(--border)] flex items-center gap-3 text-sm text-[var(--muted)]">
                <HelixLoader className="shrink-0 scale-75" />
                <p>
                  Waiting for the host to start <strong>{currentGame.name}</strong>...
                </p>
              </div>
            )}
          </div>

          {isHost ? (
            <SettingsComponent
              meta={currentGame}
              settings={room.settings}
              isHost={isHost}
              onChange={async (patch) => {
                const res = await updateSettings(patch);
                if (!res.ok) showToast(res.error, "error");
              }}
            />
          ) : (
            <div className="ctp-card p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <h3 className="text-base font-semibold tracking-tight">Game Settings</h3>
                  <p className="text-sm text-[var(--muted)]">
                    Waiting for the host to set up <strong>{currentGame.name}</strong> and start the match.
                  </p>
                </div>
                <HelixLoader className="shrink-0 scale-75 mt-0.5" />
              </div>
              <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 text-xs text-[var(--muted)] space-y-1">
                <div>
                  <span className="font-semibold text-[var(--text)]">Game:</span> {currentGame.name}
                </div>
                <div>
                  <span className="font-semibold text-[var(--text)]">Players:</span> {room.players.length}/{currentGame.maxPlayers}
                </div>
              </div>
              <div className="space-y-2 pt-1">
                <p className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
                  Ask Host to Modify
                </p>
                <div className="flex flex-wrap gap-2">
                  {[
                    "Can we change the settings?",
                    "Can we switch the game?",
                    "Ready when you are!",
                  ].map((msg) => (
                    <button
                      key={msg}
                      type="button"
                      onClick={() => {
                        void sendChat(msg);
                        showToast("Sent request to host in chat", "success");
                      }}
                      className="ctp-btn-secondary min-h-[34px] px-3 text-xs"
                    >
                      {msg}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      <HowToPlayModal
        open={howToOpen}
        onClose={() => setHowToOpen(false)}
        gameName={currentGame.name}
        info={currentGame.howToPlay}
      />
    </div>
  );
}
