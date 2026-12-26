import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  ArrowDown,
  Crown,
  Edit2,
  MessageSquare,
  Reply,
  Send,
  SmilePlus,
  Trash2,
  Users,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { PixelAvatarBadge } from "../auth/PixelAvatarBadge";
import { useSocket } from "../context/SocketContext";
import { GroupIconBadge } from "./GroupIconBadge";
import { HelixLoader } from "./HelixLoader";

export interface GroupChatReaction {
  emoji: string;
  count: number;
  reactedByMe: boolean;
}

export interface GroupChatMessage {
  id: string;
  groupId: string;
  senderId: string;
  senderPlayerId: string;
  senderDisplayName: string;
  senderAvatarKey: string;
  senderRole: "owner" | "member";
  content: string;
  replyTo: {
    id: string;
    senderId: string;
    senderDisplayName: string;
    content: string;
    deleted: boolean;
  } | null;
  reactions: GroupChatReaction[];
  editedAt: string | null;
  deletedAt: string | null;
  createdAt: string;
}

interface GroupChatPanelProps {
  groupId: string;
  groupName: string;
  groupIconKey: string;
  memberCount: number;
  onlineCount: number;
  isOwner: boolean;
  membersOpen: boolean;
  onToggleMembers: () => void;
}

const QUICK_EMOJIS = ["👍", "🔥", "😂", "❤️", "🎮", "👑"];

function formatTime(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function renderFormattedText(text: string): ReactNode[] {
  // Safe inline formatting for **bold**, *italic*, and `code` without HTML injection
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={idx} className="font-bold text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
      return (
        <em key={idx} className="italic text-violet-100">
          {part.slice(1, -1)}
        </em>
      );
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code
          key={idx}
          className="rounded bg-violet-950/80 border border-violet-500/30 px-1.5 py-0.5 font-mono text-[12px] text-violet-200"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

export function GroupChatPanel({
  groupId,
  groupName,
  groupIconKey,
  memberCount,
  onlineCount,
  isOwner,
  membersOpen,
  onToggleMembers,
}: GroupChatPanelProps) {
  const { user, apiFetch } = useAuth();
  const { connected, subscribeGroupChat } = useSocket();

  const [messages, setMessages] = useState<GroupChatMessage[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [replyTo, setReplyTo] = useState<GroupChatMessage | null>(null);
  const [editingMsg, setEditingMsg] = useState<GroupChatMessage | null>(null);
  const [editText, setEditText] = useState("");
  const [emojiMenuFor, setEmojiMenuFor] = useState<string | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const isNearBottomRef = useRef(true);

  const scrollToBottom = useCallback((smooth = false) => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({
      top: el.scrollHeight,
      behavior: smooth ? "smooth" : "auto",
    });
    setUnreadCount(0);
  }, []);

  const loadRecent = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch(`/api/groups/${groupId}/messages?limit=40`);
      if (!res.ok) {
        const d = (await res.json().catch(() => ({}))) as { error?: string };
        setError(d.error || "Unable to load messages.");
        return;
      }
      const data = (await res.json()) as {
        messages?: GroupChatMessage[];
        hasMore?: boolean;
      };
      setMessages(data.messages ?? []);
      setHasMore(Boolean(data.hasMore));
      requestAnimationFrame(() => scrollToBottom(false));
    } catch {
      setError("Network error while loading chat history.");
    } finally {
      setLoading(false);
    }
  }, [apiFetch, groupId, scrollToBottom]);

  useEffect(() => {
    void loadRecent();
  }, [loadRecent]);

  const loadOlder = useCallback(async () => {
    if (loadingOlder || !hasMore || messages.length === 0) return;
    const el = scrollRef.current;
    const prevHeight = el?.scrollHeight ?? 0;
    const oldest = messages[0]?.createdAt;
    if (!oldest) return;

    setLoadingOlder(true);
    try {
      const res = await apiFetch(
        `/api/groups/${groupId}/messages?limit=40&before=${encodeURIComponent(oldest)}`
      );
      if (res.ok) {
        const data = (await res.json()) as {
          messages?: GroupChatMessage[];
          hasMore?: boolean;
        };
        const older = data.messages ?? [];
        setHasMore(Boolean(data.hasMore));
        if (older.length > 0) {
          setMessages((prev) => {
            const seen = new Set(prev.map((m) => m.id));
            const uniqueOlder = older.filter((m) => !seen.has(m.id));
            return [...uniqueOlder, ...prev];
          });
          requestAnimationFrame(() => {
            if (el) {
              el.scrollTop = el.scrollHeight - prevHeight;
            }
          });
        }
      }
    } finally {
      setLoadingOlder(false);
    }
  }, [apiFetch, groupId, hasMore, loadingOlder, messages]);

  useEffect(() => {
    const unsub = subscribeGroupChat(groupId, {
      onMessage: (raw) => {
        const msg = raw as GroupChatMessage;
        if (!msg || msg.groupId !== groupId) return;
        setMessages((prev) => {
          if (prev.some((m) => m.id === msg.id)) return prev;
          return [...prev, msg];
        });
        if (isNearBottomRef.current || msg.senderId === user?.id) {
          requestAnimationFrame(() => scrollToBottom(true));
        } else {
          setUnreadCount((c) => c + 1);
        }
      },
      onUpdated: (raw) => {
        const msg = raw as GroupChatMessage;
        if (!msg || msg.groupId !== groupId) return;
        setMessages((prev) =>
          prev.map((m) => (m.id === msg.id ? { ...msg, reactions: m.reactions } : m))
        );
      },
      onDeleted: (data) => {
        if (data.groupId !== groupId) return;
        setMessages((prev) => prev.filter((m) => m.id !== data.messageId));
      },
      onReaction: (data) => {
        if (data.groupId !== groupId) return;
        setMessages((prev) =>
          prev.map((m) => {
            if (m.id !== data.messageId) return m;
            const prevMap = new Map(m.reactions.map((r) => [r.emoji, r]));
            const nextReactions: GroupChatReaction[] = data.reactions.map((r) => {
              const old = prevMap.get(r.emoji);
              let reactedByMe = old?.reactedByMe ?? false;
              if (data.actorUserId === user?.id) {
                reactedByMe = !old?.reactedByMe ? true : (old ? !old.reactedByMe : false);
                // Re-sync cleanly on next fetch or direct toggle response
              }
              return { emoji: r.emoji, count: r.count, reactedByMe };
            });
            return { ...m, reactions: nextReactions };
          })
        );
      },
      onReconnectSync: () => {
        void loadRecent();
      },
    });
    return unsub;
  }, [groupId, loadRecent, scrollToBottom, subscribeGroupChat, user?.id]);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    isNearBottomRef.current = distFromBottom < 80;
    if (isNearBottomRef.current && unreadCount > 0) {
      setUnreadCount(0);
    }
    if (el.scrollTop < 48 && hasMore && !loadingOlder) {
      void loadOlder();
    }
  };

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    const content = input.trim();
    if (!content || sending) return;
    setError(null);
    setSending(true);
    try {
      const res = await apiFetch(`/api/groups/${groupId}/messages`, {
        method: "POST",
        body: JSON.stringify({
          content,
          replyToId: replyTo?.id ?? null,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        message?: GroupChatMessage;
        error?: string;
      };
      if (!res.ok || !data.message) {
        setError(data.error || "Failed to send message.");
        return;
      }
      setInput("");
      setReplyTo(null);
      setMessages((prev) => {
        if (prev.some((m) => m.id === data.message!.id)) return prev;
        return [...prev, data.message!];
      });
      requestAnimationFrame(() => scrollToBottom(true));
    } catch {
      setError("Network error while sending message.");
    } finally {
      setSending(false);
    }
  };

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingMsg) return;
    const content = editText.trim();
    if (!content) return;
    try {
      const res = await apiFetch(`/api/groups/${groupId}/messages/${editingMsg.id}`, {
        method: "PATCH",
        body: JSON.stringify({ content }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        message?: GroupChatMessage;
        error?: string;
      };
      if (!res.ok || !data.message) {
        setError(data.error || "Could not edit message.");
        return;
      }
      setMessages((prev) =>
        prev.map((m) => (m.id === editingMsg.id ? data.message! : m))
      );
      setEditingMsg(null);
      setEditText("");
    } catch {
      setError("Network error while editing message.");
    }
  };

  const handleDelete = async (messageId: string) => {
    try {
      const res = await apiFetch(`/api/groups/${groupId}/messages/${messageId}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setMessages((prev) => prev.filter((m) => m.id !== messageId));
      } else {
        const d = (await res.json().catch(() => ({}))) as { error?: string };
        setError(d.error || "Could not delete message.");
      }
    } catch {
      setError("Network error while deleting message.");
    }
  };

  const handleToggleReaction = async (messageId: string, emoji: string) => {
    setEmojiMenuFor(null);
    try {
      const res = await apiFetch(`/api/groups/${groupId}/messages/${messageId}/reactions`, {
        method: "POST",
        body: JSON.stringify({ emoji }),
      });
      if (res.ok) {
        const data = (await res.json()) as { reactions: GroupChatReaction[] };
        setMessages((prev) =>
          prev.map((m) => (m.id === messageId ? { ...m, reactions: data.reactions } : m))
        );
      }
    } catch {
      // ignore transient error
    }
  };

  return (
    <section
      aria-label="Group Chat"
      className="flex flex-col rounded-3xl border border-violet-500/30 bg-[#0b0716] overflow-hidden h-[560px] sm:h-[620px]"
    >
      {/* Chat Header */}
      <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 border-b border-violet-500/20 bg-[#0f0a1e]">
        <div className="flex items-center gap-3 min-w-0">
          <GroupIconBadge iconKey={groupIconKey} size="sm" />
          <div className="min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <h2 className="text-sm sm:text-base font-extrabold text-white truncate">
                {groupName} Chat
              </h2>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-mono font-bold ${
                  connected
                    ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30"
                    : "bg-amber-500/15 text-amber-300 border border-amber-500/30"
                }`}
              >
                {connected ? <Wifi className="w-2.5 h-2.5" /> : <WifiOff className="w-2.5 h-2.5" />}
                {connected ? "Live" : "Reconnecting"}
              </span>
            </div>
            <div className="text-[11px] font-mono-tabular text-violet-200/70 flex items-center gap-2">
              <span>{memberCount} members</span>
              <span>·</span>
              <span className="text-emerald-400">{onlineCount} online</span>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onToggleMembers}
          aria-expanded={membersOpen}
          className={`btn fx-50 !min-h-[36px] !px-3.5 !py-1.5 !rounded-full !text-xs !normal-case !tracking-normal font-bold shrink-0 ${
            membersOpen
              ? "!border-violet-400/70 bg-violet-500/20 !text-white"
              : "!border-violet-500/30 !text-violet-200"
          }`}
        >
          <span className="btn-label">
            <Users className="w-3.5 h-3.5" />
            <span className="hidden xs:inline">{membersOpen ? "Hide Members" : "Members"}</span>
          </span>
        </button>
      </div>

      {/* Messages List */}
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="relative flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-3 bg-gradient-to-b from-[#090612] to-[#0d081a]"
      >
        {hasMore && (
          <div className="flex justify-center pb-2">
            <button
              type="button"
              disabled={loadingOlder}
              onClick={() => void loadOlder()}
              className="rounded-full border border-violet-500/30 bg-[#120c24] px-3.5 py-1 text-[11px] font-mono text-violet-200 hover:border-violet-400 transition"
            >
              {loadingOlder ? "Loading older..." : "Load older messages"}
            </button>
          </div>
        )}

        {loading ? (
          <div className="h-full flex flex-col items-center justify-center gap-3 text-xs text-violet-200/70">
            <HelixLoader />
            <span>Loading group messages...</span>
          </div>
        ) : messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-4 space-y-2.5">
            <div className="w-12 h-12 rounded-2xl border border-violet-500/30 bg-violet-500/10 flex items-center justify-center text-violet-300">
              <MessageSquare className="w-6 h-6" />
            </div>
            <div className="text-sm font-bold text-white">No messages yet</div>
            <p className="text-xs text-violet-200/65 max-w-xs">
              Start the conversation with your squad! Supports **bold**, *italic*, and `code`.
            </p>
          </div>
        ) : (
          messages.map((m) => {
            const isMine = m.senderId === user?.id;
            const canDelete = isMine || isOwner;
            const isEditing = editingMsg?.id === m.id;

            return (
              <div
                key={m.id}
                className={`group flex items-start gap-3 [content-visibility:auto] [contain-intrinsic-size:72px] ${isMine ? "flex-row-reverse" : ""}`}
              >
                <div className="shrink-0 pt-0.5">
                  <PixelAvatarBadge avatarKey={m.senderAvatarKey} size={34} animated={false} />
                </div>

                <div className={`max-w-[82%] sm:max-w-[74%] space-y-1 ${isMine ? "items-end flex flex-col" : ""}`}>
                  <div className={`flex items-center gap-2 text-[11px] ${isMine ? "flex-row-reverse" : ""}`}>
                    <span className="font-bold text-violet-100">{m.senderDisplayName}</span>
                    {m.senderRole === "owner" && (
                      <Crown className="w-3 h-3 text-amber-400" aria-label="Group Owner" />
                    )}
                    <span className="font-mono text-[10px] text-violet-300/60">
                      {formatTime(m.createdAt)}
                    </span>
                    {m.editedAt && (
                      <span className="text-[10px] italic text-violet-300/50">(edited)</span>
                    )}
                  </div>

                  {/* Bubble */}
                  <div
                    className={`relative rounded-2xl px-3.5 py-2.5 text-xs sm:text-sm leading-relaxed border ${
                      isMine
                        ? "bg-[#1a1133] border-violet-400/40 text-violet-50"
                        : "bg-[#110c21] border-violet-500/20 text-violet-100"
                    }`}
                  >
                    {m.replyTo && (
                      <div className="mb-2 rounded-lg border-l-2 border-violet-400 bg-black/30 px-2.5 py-1.5 text-[11px]">
                        <div className="font-bold text-violet-300">{m.replyTo.senderDisplayName}</div>
                        <div className="text-violet-200/70 truncate max-w-[260px]">
                          {m.replyTo.content}
                        </div>
                      </div>
                    )}

                    {isEditing ? (
                      <form onSubmit={handleSaveEdit} className="space-y-2 min-w-[200px]">
                        <input
                          type="text"
                          value={editText}
                          maxLength={2000}
                          onChange={(e) => setEditText(e.target.value)}
                          autoFocus
                          className="ctp-input w-full text-xs !bg-[#090612] !border-violet-400/50"
                        />
                        <div className="flex items-center gap-1.5 justify-end">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingMsg(null);
                              setEditText("");
                            }}
                            className="rounded-lg border border-violet-500/30 px-2 py-1 text-[10px] text-violet-200"
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            className="rounded-lg bg-violet-600 px-2.5 py-1 text-[10px] font-bold text-white"
                          >
                            Save
                          </button>
                        </div>
                      </form>
                    ) : (
                      <div className="whitespace-pre-wrap break-words">
                        {renderFormattedText(m.content)}
                      </div>
                    )}
                  </div>

                  {/* Reactions + Action Toolbar */}
                  <div className={`flex flex-wrap items-center gap-1.5 ${isMine ? "justify-end" : ""}`}>
                    {m.reactions.map((r) => (
                      <button
                        key={r.emoji}
                        type="button"
                        onClick={() => void handleToggleReaction(m.id, r.emoji)}
                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] transition ${
                          r.reactedByMe
                            ? "border-violet-400/70 bg-violet-500/25 text-white"
                            : "border-violet-500/25 bg-[#120c22] text-violet-200/80 hover:border-violet-400/50"
                        }`}
                      >
                        <span>{r.emoji}</span>
                        <span className="font-mono text-[10px]">{r.count}</span>
                      </button>
                    ))}

                    <div className="relative flex items-center gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                      <button
                        type="button"
                        title="React"
                        onClick={() => setEmojiMenuFor((cur) => (cur === m.id ? null : m.id))}
                        className="rounded-lg p-1 text-violet-300/65 hover:text-white hover:bg-violet-500/15"
                      >
                        <SmilePlus className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Reply"
                        onClick={() => {
                          setReplyTo(m);
                          setEditingMsg(null);
                        }}
                        className="rounded-lg p-1 text-violet-300/65 hover:text-white hover:bg-violet-500/15"
                      >
                        <Reply className="w-3.5 h-3.5" />
                      </button>
                      {isMine && (
                        <button
                          type="button"
                          title="Edit"
                          onClick={() => {
                            setEditingMsg(m);
                            setEditText(m.content);
                            setReplyTo(null);
                          }}
                          className="rounded-lg p-1 text-violet-300/65 hover:text-white hover:bg-violet-500/15"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {canDelete && (
                        <button
                          type="button"
                          title="Delete"
                          onClick={() => void handleDelete(m.id)}
                          className="rounded-lg p-1 text-violet-300/65 hover:text-rose-400 hover:bg-rose-500/15"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}

                      {emojiMenuFor === m.id && (
                        <div className="absolute bottom-full mb-1 z-20 flex items-center gap-1 rounded-full border border-violet-400/45 bg-[#140e28] px-2 py-1 shadow-xl">
                          {QUICK_EMOJIS.map((em) => (
                            <button
                              key={em}
                              type="button"
                              onClick={() => void handleToggleReaction(m.id, em)}
                              className="hover:scale-125 transition-transform px-1 text-sm"
                            >
                              {em}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })
        )}

        {unreadCount > 0 && (
          <div className="sticky bottom-2 flex justify-center pointer-events-none">
            <button
              type="button"
              onClick={() => scrollToBottom(true)}
              className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full border border-violet-400/60 bg-violet-600/90 px-3.5 py-1 text-xs font-bold text-white shadow-lg"
            >
              <ArrowDown className="w-3.5 h-3.5" />
              <span>{unreadCount} new {unreadCount === 1 ? "message" : "messages"}</span>
            </button>
          </div>
        )}
      </div>

      {/* Error & Reply Banners + Input Composer */}
      <div className="border-t border-violet-500/20 bg-[#0f0a1e] p-3 sm:p-4 space-y-2">
        {error && (
          <div className="flex items-center justify-between rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-1.5 text-xs text-rose-300">
            <span>{error}</span>
            <button type="button" onClick={() => setError(null)} aria-label="Dismiss chat error">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {replyTo && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-violet-400/35 bg-[#150e2b] px-3 py-1.5 text-xs">
            <div className="min-w-0">
              <span className="font-bold text-violet-300">Replying to {replyTo.senderDisplayName}: </span>
              <span className="text-violet-200/75 truncate">{replyTo.content}</span>
            </div>
            <button
              type="button"
              onClick={() => setReplyTo(null)}
              aria-label="Cancel reply"
              className="text-violet-300 hover:text-white shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <form onSubmit={handleSend} className="flex items-center gap-2">
          <input
            type="text"
            value={input}
            maxLength={2000}
            onChange={(e) => setInput(e.target.value)}
            placeholder={`Message ${groupName}...`}
            aria-label={`Message ${groupName}`}
            className="flex-1 rounded-full border border-violet-500/30 bg-[#090612] px-4 py-2.5 text-sm text-white placeholder:text-violet-300/45 focus:outline-none focus:border-violet-400/75 transition"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="btn fx-26 !min-h-[42px] !rounded-full !px-5 !text-xs shrink-0"
          >
            <span className="btn-label">
              <Send className="w-3.5 h-3.5" />
              <span>{sending ? "Sending" : "Send"}</span>
            </span>
          </button>
        </form>
      </div>
    </section>
  );
}
