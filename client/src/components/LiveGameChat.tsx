import { useEffect, useRef, useState, type FormEvent } from "react";
import { motion } from "framer-motion";
import { MessageSquare, Send } from "lucide-react";
import type { RoomSnapshot } from "@ctp/shared";
import { useSocket } from "../context/SocketContext";
import { useSound } from "../context/SoundContext";
import { useToast } from "./Toast";
import { PlayerAvatar } from "./PlayerAvatar";
import { ReactionBar } from "./ReactionBar";
import { DefaultCommentIcon } from "./ReactionStageOverlay";
import { getCommentTheme, matchDefaultComment } from "../utils/defaultComments";

interface LiveGameChatProps {
  room: RoomSnapshot;
}

const CHAT_ACCENTS = [
  "#6366f1",
  "#10b981",
  "#f59e0b",
  "#ec4899",
  "#06b6d4",
  "#8b5cf6",
  "#f97316",
  "#14b8a6",
];

export function LiveGameChat({ room }: LiveGameChatProps) {
  const { sendChat, sendReaction } = useSocket();
  const { playSound } = useSound();
  const { showToast } = useToast();
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const scrollBoxRef = useRef<HTMLDivElement | null>(null);

  const playerMap = new Map(room.players.map((p) => [p.id, p]));
  const accentMap = new Map(
    room.players.map((p, idx) => [p.id, CHAT_ACCENTS[idx % CHAT_ACCENTS.length]])
  );

  useEffect(() => {
    const el = scrollBoxRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [room.chat.length]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = text.trim();
    if (!cleaned || sending) return;
    setChatError(null);
    setSending(true);
    const res = await sendChat(cleaned);
    setSending(false);
    if (!res.ok) {
      setChatError(res.error);
      showToast(res.error, "error");
      return;
    }
    const matched = matchDefaultComment(cleaned);
    if (matched) {
      const theme = getCommentTheme(matched);
      playSound(theme.sound);
      sendReaction(matched);
    }
    setText("");
  };

  return (
    <section className="ctp-container pb-10" aria-label="In-game chat">
      <div className="ctp-card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-indigo-500" />
            <h2 className="text-sm font-semibold">Live Table Chat</h2>
            {room.chat.length > 0 && (
              <span className="text-xs font-mono-tabular px-2 py-0.5 rounded-full border border-[var(--border)] bg-[var(--bg)] text-[var(--muted)]">
                {room.chat.length}
              </span>
            )}
          </div>
          <ReactionBar />
        </div>

        <div
          ref={scrollBoxRef}
          data-testid="live-game-chat-list"
          className="h-44 overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 space-y-2 text-sm"
        >
          {room.chat.length === 0 ? (
            <p className="text-xs text-[var(--muted)]">
              No messages yet — chat with the table anytime while playing.
            </p>
          ) : (
            room.chat.map((msg) => {
              const sender = playerMap.get(msg.playerId);
              const accent = accentMap.get(msg.playerId) ?? "#6366f1";
              const matched = matchDefaultComment(msg.text);
              const commentTheme = matched ? getCommentTheme(matched) : null;
              return (
                <div key={msg.id} className="flex items-start gap-2 leading-snug">
                  {sender && (
                    <PlayerAvatar
                      avatarId={sender.avatarId}
                      initials={sender.initials}
                      size="xs"
                      animated={false}
                      className="mt-0.5"
                    />
                  )}
                  <div className="min-w-0 flex-1 flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold" style={{ color: accent }}>
                      {msg.nickname}:
                    </span>
                    {commentTheme ? (
                      <motion.span
                        initial={{ scale: 0.78, opacity: 0.6 }}
                        animate={{ scale: [0.85, 1.08, 1], opacity: 1 }}
                        transition={{ duration: 0.35, ease: "easeOut" }}
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-xs font-bold ${commentTheme.chatBadgeClasses}`}
                      >
                        <DefaultCommentIcon label={commentTheme.label} className="w-3 h-3" />
                        <span>{msg.text}</span>
                      </motion.span>
                    ) : (
                      <span className="break-words">{msg.text}</span>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        <form onSubmit={handleSubmit} className="flex gap-2">
          <input
            type="text"
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              if (chatError) setChatError(null);
            }}
            maxLength={200}
            placeholder="Chat with players while playing..."
            aria-label="Game chat message"
            className="ctp-input flex-1 min-w-0"
          />
          <button
            type="submit"
            disabled={sending || !text.trim()}
            className="ctp-btn-primary shrink-0"
          >
            <Send className="w-4 h-4" />
            <span>{sending ? "Sending" : "Send"}</span>
          </button>
        </form>
        {chatError && (
          <p className="text-xs font-medium text-rose-500" role="alert">
            {chatError}
          </p>
        )}
      </div>
    </section>
  );
}
