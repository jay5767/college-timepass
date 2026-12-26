import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  Ban,
  Check,
  CheckCheck,
  CornerUpLeft,
  Edit3,
  Flag,
  Image as ImageIcon,
  Info,
  MessageSquare,
  Plus,
  Search,
  Send,
  ShieldAlert,
  Smile,
  Trash2,
  UserCheck,
  X,
} from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { PixelAvatarBadge } from "../auth/PixelAvatarBadge";
import { HelixLoader } from "../components/HelixLoader";
import { useToast } from "../components/Toast";
import { useSocket } from "../context/SocketContext";

interface ConversationItem {
  id: string;
  peerUserId: string;
  peerPlayerId: string;
  peerDisplayName: string;
  peerAvatarKey: string;
  peerLastSeenAt: string;
  peerOnline: boolean;
  lastMessagePreview: string;
  lastMessageAt: string;
  unreadCount: number;
  peerLastReadAt: string;
  blockedByMe: boolean;
  blockedMe: boolean;
}

interface DmReactionSummary {
  emoji: string;
  count: number;
  reactedByMe: boolean;
}

interface DmMessageItem {
  id: string;
  conversationId: string;
  senderId: string;
  senderDisplayName: string;
  senderAvatarKey: string;
  content: string;
  imageData: string | null;
  replyToId: string | null;
  replyTo: {
    id: string;
    senderId: string;
    senderDisplayName: string;
    content: string;
    deleted: boolean;
  } | null;
  reactions: DmReactionSummary[];
  editedAt: string | null;
  deletedAt: string | null;
  createdAt: string;
}

interface FriendChoice {
  userId: string;
  playerId: string;
  displayName: string;
  avatarKey: string;
  online: boolean;
}

const QUICK_EMOJIS = ["👍", "❤️", "😂", "🔥", "🎮", "🎉"];

function formatShortTime(iso: string): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return "";
  const d = new Date(ts);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) {
    return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }
  return d.toLocaleDateString([], { month: "short", day: "numeric" });
}

export function MessagesPage() {
  const { user, apiFetch, openLoginModal } = useAuth();
  const { showToast } = useToast();
  const { subscribeDmEvents, emitDmTyping } = useSocket();
  const { conversationId: paramConvId } = useParams<{ conversationId?: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [loadingConvs, setLoadingConvs] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedConvId, setSelectedConvId] = useState<string | null>(paramConvId ?? null);
  const [detailsOpen, setDetailsOpen] = useState(false);

  // Active Chat Messages
  const [messages, setMessages] = useState<DmMessageItem[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [peerTyping, setPeerTyping] = useState(false);

  // Composer state
  const [inputText, setInputText] = useState("");
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [replyTarget, setReplyTarget] = useState<DmMessageItem | null>(null);
  const [editingMsg, setEditingMsg] = useState<DmMessageItem | null>(null);
  const [sending, setSending] = useState(false);
  const [reactPickerMsgId, setReactPickerMsgId] = useState<string | null>(null);
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);

  // New Conversation Modal
  const [newDmOpen, setNewDmOpen] = useState(false);
  const [friends, setFriends] = useState<FriendChoice[]>([]);
  const [friendSearch, setFriendSearch] = useState("");

  // Report Modal
  const [reportOpen, setReportOpen] = useState(false);
  const [reportMessageId, setReportMessageId] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState("");
  const [submittingReport, setSubmittingReport] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const typingTimeoutRef = useRef<number | null>(null);

  const activeConv = useMemo(
    () => conversations.find((c) => c.id === selectedConvId) ?? null,
    [conversations, selectedConvId]
  );

  const loadConversations = useCallback(async () => {
    if (!user) {
      setConversations([]);
      setLoadingConvs(false);
      return;
    }
    try {
      const res = await apiFetch("/api/dm/conversations");
      const data = await res.json();
      if (data.ok && Array.isArray(data.conversations)) {
        setConversations(data.conversations);
      }
    } catch {
      // ignore
    } finally {
      setLoadingConvs(false);
    }
  }, [apiFetch, user]);

  useEffect(() => {
    void loadConversations();
  }, [loadConversations]);

  // Support /messages/:conversationId route param
  useEffect(() => {
    if (paramConvId) {
      setSelectedConvId(paramConvId);
    }
  }, [paramConvId]);

  // Support ?user=<friendUserId> to open/start a DM directly from Friends or Profile
  useEffect(() => {
    const targetUserId = searchParams.get("user")?.trim();
    if (!targetUserId || !user) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await apiFetch("/api/dm/conversations", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ targetUserId }),
        });
        const data = await res.json();
        if (!cancelled && res.ok && data.ok && data.conversation) {
          setSearchParams({}, { replace: true });
          await loadConversations();
          setSelectedConvId(data.conversation.id);
        } else if (!cancelled && !res.ok) {
          showToast(data.error ?? "Unable to start conversation.", "error");
          setSearchParams({}, { replace: true });
        }
      } catch {
        // ignore
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [searchParams, user, apiFetch, setSearchParams, loadConversations, showToast]);

  const markAsRead = useCallback(
    async (convId: string) => {
      try {
        await apiFetch(`/api/dm/conversations/${encodeURIComponent(convId)}/read`, {
          method: "POST",
        });
        setConversations((prev) =>
          prev.map((c) => (c.id === convId ? { ...c, unreadCount: 0 } : c))
        );
      } catch {
        // ignore
      }
    },
    [apiFetch]
  );

  // Load messages when active conversation changes
  useEffect(() => {
    if (!selectedConvId || !user) {
      setMessages([]);
      setHasMore(false);
      return;
    }
    let cancelled = false;
    setLoadingMsgs(true);
    setPeerTyping(false);
    setReplyTarget(null);
    setEditingMsg(null);
    (async () => {
      try {
        const res = await apiFetch(
          `/api/dm/conversations/${encodeURIComponent(selectedConvId)}/messages?limit=50`
        );
        const data = await res.json();
        if (!cancelled && data.ok && Array.isArray(data.messages)) {
          setMessages(data.messages);
          setHasMore(Boolean(data.hasMore));
          void markAsRead(selectedConvId);
        }
      } catch {
        // ignore
      } finally {
        if (!cancelled) setLoadingMsgs(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedConvId, user, apiFetch, markAsRead]);

  // Real-time Socket.IO subscription
  useEffect(() => {
    if (!user) return;
    return subscribeDmEvents({
      conversationId: selectedConvId,
      onMessage: (raw) => {
        const msg = raw as DmMessageItem;
        if (msg.conversationId === selectedConvId) {
          setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
          if (msg.senderId !== user.id) {
            void markAsRead(selectedConvId);
          }
          setPeerTyping(false);
        }
        void loadConversations();
      },
      onEdited: (raw) => {
        const updated = raw as DmMessageItem;
        if (updated.conversationId === selectedConvId) {
          setMessages((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
        }
        void loadConversations();
      },
      onDeleted: (data) => {
        if (data.conversationId === selectedConvId) {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === data.id
                ? { ...m, content: "", imageData: null, deletedAt: new Date().toISOString(), reactions: [] }
                : m
            )
          );
        }
        void loadConversations();
      },
      onReaction: (data) => {
        if (data.conversationId !== selectedConvId) return;
        setMessages((prev) =>
          prev.map((m) => {
            if (m.id !== data.messageId) return m;
            return {
              ...m,
              reactions: data.reactions.map((r) => {
                const prevMine = m.reactions.find((x) => x.emoji === r.emoji)?.reactedByMe ?? false;
                return { emoji: r.emoji, count: r.count, reactedByMe: prevMine };
              }),
            };
          })
        );
      },
      onRead: (data) => {
        setConversations((prev) =>
          prev.map((c) =>
            c.id === data.conversationId && c.peerUserId === data.userId
              ? { ...c, peerLastReadAt: data.readAt }
              : c
          )
        );
      },
      onTyping: (data) => {
        if (data.conversationId === selectedConvId && data.userId !== user.id) {
          setPeerTyping(data.isTyping);
        }
      },
      onBlockChanged: () => {
        void loadConversations();
      },
    });
  }, [user, selectedConvId, subscribeDmEvents, markAsRead, loadConversations]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, selectedConvId]);

  const loadOlderMessages = async () => {
    if (!selectedConvId || !messages[0] || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const res = await apiFetch(
        `/api/dm/conversations/${encodeURIComponent(selectedConvId)}/messages?limit=50&before=${encodeURIComponent(
          messages[0].createdAt
        )}`
      );
      const data = await res.json();
      if (data.ok && Array.isArray(data.messages)) {
        setMessages((prev) => [...data.messages, ...prev]);
        setHasMore(Boolean(data.hasMore));
      }
    } catch {
      // ignore
    } finally {
      setLoadingOlder(false);
    }
  };

  const openNewDmModal = async () => {
    if (!user) {
      openLoginModal();
      return;
    }
    setNewDmOpen(true);
    try {
      const res = await apiFetch("/api/friends");
      const data = await res.json();
      if (data.ok && Array.isArray(data.friends)) {
        setFriends(data.friends);
      }
    } catch {
      // ignore
    }
  };

  const startConversationWith = async (targetUserId: string) => {
    try {
      const res = await apiFetch("/api/dm/conversations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetUserId }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        showToast(data.error ?? "Unable to start conversation.", "error");
        return;
      }
      setNewDmOpen(false);
      await loadConversations();
      setSelectedConvId(data.conversation.id);
      navigate(`/messages/${encodeURIComponent(data.conversation.id)}`, { replace: true });
    } catch {
      showToast("Network error.", "error");
    }
  };

  const handleImagePick = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp", "image/gif"].includes(file.type)) {
      showToast("Only PNG, JPEG, WEBP, or GIF images are supported.", "error");
      return;
    }
    if (file.size > 1_050_000) {
      showToast("Image must be under 1 MB.", "error");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setImagePreview(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleInputChange = (val: string) => {
    setInputText(val);
    if (!selectedConvId) return;
    emitDmTyping(selectedConvId, val.trim().length > 0);
    if (typingTimeoutRef.current) window.clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = window.setTimeout(() => {
      emitDmTyping(selectedConvId, false);
    }, 2000);
  };

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedConvId || sending) return;
    const trimmed = inputText.trim();

    if (editingMsg) {
      if (!trimmed) return;
      setSending(true);
      try {
        const res = await apiFetch(`/api/dm/messages/${encodeURIComponent(editingMsg.id)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ content: trimmed }),
        });
        const data = await res.json();
        if (res.ok && data.ok && data.message) {
          setMessages((prev) => prev.map((m) => (m.id === data.message.id ? data.message : m)));
          setEditingMsg(null);
          setInputText("");
        } else {
          showToast(data.error ?? "Failed to edit message.", "error");
        }
      } finally {
        setSending(false);
      }
      return;
    }

    if (!trimmed && !imagePreview) return;
    setSending(true);
    try {
      const res = await apiFetch(
        `/api/dm/conversations/${encodeURIComponent(selectedConvId)}/messages`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            content: trimmed,
            imageData: imagePreview,
            replyToId: replyTarget?.id ?? null,
          }),
        }
      );
      const data = await res.json();
      if (res.ok && data.ok && data.message) {
        setMessages((prev) =>
          prev.some((m) => m.id === data.message.id) ? prev : [...prev, data.message]
        );
        setInputText("");
        setImagePreview(null);
        setReplyTarget(null);
        emitDmTyping(selectedConvId, false);
        void loadConversations();
      } else {
        showToast(data.error ?? "Failed to send message.", "error");
      }
    } catch {
      showToast("Network error while sending message.", "error");
    } finally {
      setSending(false);
    }
  };

  const handleDeleteMsg = async (msgId: string) => {
    try {
      const res = await apiFetch(`/api/dm/messages/${encodeURIComponent(msgId)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === msgId
              ? { ...m, content: "", imageData: null, deletedAt: new Date().toISOString(), reactions: [] }
              : m
          )
        );
        void loadConversations();
      }
    } catch {
      showToast("Failed to delete message.", "error");
    }
  };

  const handleToggleReaction = async (msgId: string, emoji: string) => {
    setReactPickerMsgId(null);
    try {
      const res = await apiFetch(`/api/dm/messages/${encodeURIComponent(msgId)}/reactions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ emoji }),
      });
      const data = await res.json();
      if (res.ok && data.ok && Array.isArray(data.reactions)) {
        setMessages((prev) =>
          prev.map((m) => (m.id === msgId ? { ...m, reactions: data.reactions } : m))
        );
      }
    } catch {
      // ignore
    }
  };

  const handleToggleBlock = async (peerId: string, currentlyBlocked: boolean) => {
    try {
      const res = await apiFetch(`/api/dm/block/${encodeURIComponent(peerId)}`, {
        method: currentlyBlocked ? "DELETE" : "POST",
      });
      if (res.ok) {
        showToast(currentlyBlocked ? "Player unblocked." : "Player blocked.", "info");
        await loadConversations();
      }
    } catch {
      showToast("Failed to update block status.", "error");
    }
  };

  const handleSubmitReport = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeConv || !reportReason.trim() || submittingReport) return;
    setSubmittingReport(true);
    try {
      const res = await apiFetch("/api/dm/report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reportedUserId: activeConv.peerUserId,
          conversationId: activeConv.id,
          messageId: reportMessageId,
          reason: reportReason.trim(),
        }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        setReportOpen(false);
        setReportReason("");
        setReportMessageId(null);
        showToast("Report submitted. Thank you for keeping RAGNAROK safe.", "success");
      } else {
        showToast(data.error ?? "Failed to submit report.", "error");
      }
    } finally {
      setSubmittingReport(false);
    }
  };

  const filteredConversations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter(
      (c) =>
        c.peerDisplayName.toLowerCase().includes(q) ||
        c.peerPlayerId.toLowerCase().includes(q) ||
        c.lastMessagePreview.toLowerCase().includes(q)
    );
  }, [conversations, searchQuery]);

  const filteredFriends = useMemo(() => {
    const q = friendSearch.trim().toLowerCase();
    if (!q) return friends;
    return friends.filter(
      (f) => f.displayName.toLowerCase().includes(q) || f.playerId.toLowerCase().includes(q)
    );
  }, [friends, friendSearch]);

  // Identify latest own non-deleted message that has been read by peer
  const lastReadOwnMessageId = useMemo(() => {
    if (!activeConv || !user) return null;
    const peerReadTs = Date.parse(activeConv.peerLastReadAt);
    if (!Number.isFinite(peerReadTs)) return null;
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      const m = messages[i];
      if (m.senderId === user.id && !m.deletedAt && Date.parse(m.createdAt) <= peerReadTs) {
        return m.id;
      }
    }
    return null;
  }, [activeConv, user, messages]);

  if (!user) {
    return (
      <div className="ctp-container py-12">
        <div className="friends-banner rounded-3xl border border-purple-500/35 p-8 text-center space-y-4 max-w-xl mx-auto">
          <MessageSquare className="w-12 h-12 text-purple-400 mx-auto" />
          <h1 className="text-2xl font-black text-[var(--text)] dark:text-white">
            <span className="fx-microchip !p-0 !border-0 !text-2xl">Direct Messages</span>
          </h1>
          <p className="text-sm text-[var(--muted)] dark:text-[var(--text)] dark:text-white/75">
            Sign in to message your RAGNAROK friends privately in real time.
          </p>
          <button
            type="button"
            onClick={openLoginModal}
            className="btn fx-26 !rounded-xl !px-6 !py-3 !text-xs font-bold"
            style={
              {
                "--bink": "#8b5cf6",
                "--bsurf": "#130d24",
                color: "#ffffff",
                borderColor: "rgba(168,85,247,0.6)",
              } as React.CSSProperties
            }
          >
            <span className="btn-label">Sign In to Continue</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="h-[calc(100vh-4rem)] min-h-[580px] flex bg-[var(--bg)] dark:bg-[var(--bg)] dark:bg-[#07050e] text-[var(--text)] dark:text-[var(--text)] dark:text-white overflow-hidden">
      {/* LEFT PANEL — CONVERSATIONS INBOX */}
      <aside
        className={`${
          selectedConvId ? "hidden md:flex" : "flex"
        } flex-col w-full md:w-80 shrink-0 bg-[var(--surface)] dark:bg-[#0c0817] border-r border-purple-500/20 min-h-0`}
      >
        <div className="p-4 border-b border-purple-500/20 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h1 className="text-lg font-black text-[var(--text)] dark:text-white">
              <span className="fx-microchip !p-0 !border-0 !text-lg">Messages</span>
            </h1>
            <button
              type="button"
              onClick={() => void openNewDmModal()}
              className="btn fx-26 !py-1.5 !px-3 !rounded-xl !text-[11px] font-bold inline-flex items-center gap-1"
              style={
                {
                  "--bink": "#8b5cf6",
                  "--bsurf": "#130d24",
                  color: "#ffffff",
                  borderColor: "rgba(168,85,247,0.55)",
                } as React.CSSProperties
              }
            >
              <span className="btn-label inline-flex items-center gap-1">
                <Plus className="w-3.5 h-3.5" />
                New
              </span>
            </button>
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[var(--muted)] dark:text-white/45 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search conversations..."
              className="ctp-input !pl-9 !py-2 text-xs w-full !bg-black/40"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
          {loadingConvs ? (
            <div className="flex justify-center py-10">
              <HelixLoader />
            </div>
          ) : filteredConversations.length === 0 ? (
            <div className="text-center py-12 px-4 space-y-3">
              <MessageSquare className="w-9 h-9 text-purple-400/70 mx-auto" />
              <div className="text-sm font-bold text-[var(--text)] dark:text-white">No conversations yet</div>
              <p className="text-xs text-[var(--muted)] dark:text-[var(--text)] dark:text-white/55">
                Start a private chat with any of your RAGNAROK friends.
              </p>
              <button
                type="button"
                onClick={() => void openNewDmModal()}
                className="btn fx-50 !py-2 !px-4 !rounded-xl !text-xs font-bold"
                style={
                  {
                    "--bink": "#a855f7",
                    "--bsurf": "#140c24",
                    color: "#e9d5ff",
                    borderColor: "rgba(168,85,247,0.45)",
                  } as React.CSSProperties
                }
              >
                <span className="btn-label">Start New Conversation</span>
              </button>
            </div>
          ) : (
            filteredConversations.map((c) => {
              const active = c.id === selectedConvId;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setSelectedConvId(c.id);
                    navigate(`/messages/${encodeURIComponent(c.id)}`, { replace: true });
                  }}
                  className={`direction-btn relative w-full text-left p-2.5 rounded-2xl border flex items-center gap-3 transition-all ${
                    active
                      ? "border-purple-400/65 bg-purple-600/25 shadow-[0_0_20px_rgba(139,92,246,0.22)]"
                      : "border-transparent hover:border-purple-500/30 hover:bg-[var(--bg)] dark:bg-white/[0.04]"
                  }`}
                >
                  <div className="relative shrink-0">
                    <PixelAvatarBadge avatarKey={c.peerAvatarKey} size={40} />
                    <span
                      className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-[#0c0817] ${
                        c.peerOnline ? "bg-emerald-400" : "bg-zinc-500"
                      }`}
                    />
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-[var(--text)] dark:text-white truncate">
                        {c.peerDisplayName}
                      </span>
                      <span className="text-[10px] font-mono text-[var(--muted)] dark:text-[var(--text)] dark:text-white/45 shrink-0">
                        {formatShortTime(c.lastMessageAt)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2 mt-0.5">
                      <p className="text-[11px] text-[var(--muted)] dark:text-[var(--text)] dark:text-white/60 truncate">{c.lastMessagePreview}</p>
                      {c.unreadCount > 0 && (
                        <span className="px-1.5 py-0.5 rounded-full bg-purple-500 text-[var(--text)] dark:text-white text-[10px] font-mono font-bold shrink-0">
                          {c.unreadCount}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* MIDDLE PANEL — ACTIVE PRIVATE CHAT */}
      <main
        className={`${
          selectedConvId ? "flex" : "hidden md:flex"
        } flex-1 flex-col min-w-0 bg-[radial-gradient(circle_at_top,rgba(139,92,246,0.1),transparent_55%),#07050e]`}
      >
        {activeConv ? (
          <>
            {/* Chat Header */}
            <header className="px-4 py-3 border-b border-purple-500/20 bg-[var(--surface)] dark:bg-[#0b0715]/90 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedConvId(null);
                    navigate("/messages", { replace: true });
                  }}
                  className="md:hidden p-1.5 rounded-xl border border-[var(--border)] dark:border-white/10 hover:bg-white/10"
                  aria-label="Back to inbox"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <div className="relative shrink-0">
                  <PixelAvatarBadge avatarKey={activeConv.peerAvatarKey} size={38} />
                  <span
                    className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-[#0b0715] ${
                      activeConv.peerOnline ? "bg-emerald-400" : "bg-zinc-500"
                    }`}
                  />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-black text-[var(--text)] dark:text-white truncate">{activeConv.peerDisplayName}</div>
                  <div className="text-[11px] text-[var(--muted)] dark:text-[var(--text)] dark:text-white/55">
                    {peerTyping
                      ? "Typing…"
                      : activeConv.peerOnline
                        ? "Online"
                        : "Offline"}
                    <span className="font-mono opacity-75"> · #{activeConv.peerPlayerId}</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setDetailsOpen((v) => !v)}
                  className={`p-2 rounded-xl border transition ${
                    detailsOpen
                      ? "border-purple-400 bg-purple-500/25 text-white"
                      : "border-[var(--border)] dark:border-white/10 bg-white/5 text-[var(--muted)] dark:text-white/75 hover:text-white"
                  }`}
                  title="Profile & safety details"
                  aria-label="Profile details"
                >
                  <Info className="w-4 h-4" />
                </button>
              </div>
            </header>

            {/* Message History */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3">
              {hasMore && (
                <div className="flex justify-center">
                  <button
                    type="button"
                    disabled={loadingOlder}
                    onClick={() => void loadOlderMessages()}
                    className="px-3.5 py-1.5 rounded-xl border border-purple-500/35 bg-purple-500/10 text-xs font-bold text-purple-700 dark:text-purple-200 hover:bg-purple-500/20"
                  >
                    {loadingOlder ? "Loading…" : "Load older messages"}
                  </button>
                </div>
              )}

              {loadingMsgs ? (
                <div className="flex justify-center py-12">
                  <HelixLoader />
                </div>
              ) : messages.length === 0 ? (
                <div className="text-center py-16 space-y-2 text-[var(--muted)] dark:text-[var(--text)] dark:text-white/55">
                  <PixelAvatarBadge avatarKey={activeConv.peerAvatarKey} size={56} />
                  <p className="text-sm font-bold text-[var(--text)] dark:text-white pt-2">
                    Say hello to {activeConv.peerDisplayName}!
                  </p>
                  <p className="text-xs">This is the start of your private conversation.</p>
                </div>
              ) : (
                messages.map((m) => {
                  const isMine = m.senderId === user.id;
                  const isDeleted = Boolean(m.deletedAt);
                  return (
                    <div
                      key={m.id}
                      className={`group flex items-start gap-3 ${isMine ? "flex-row-reverse text-right" : ""}`}
                    >
                      {/* Static avatar in chat for zero lag */}
                      <div className="shrink-0 mt-0.5">
                        <PixelAvatarBadge avatarKey={m.senderAvatarKey} size={34} />
                      </div>

                      <div className={`max-w-[78%] sm:max-w-[68%] space-y-1 ${isMine ? "items-end" : "items-start"} flex flex-col`}>
                        <div className={`flex items-center gap-2 text-[10px] text-[var(--muted)] dark:text-[var(--text)] dark:text-white/45 ${isMine ? "flex-row-reverse" : ""}`}>
                          <span className="font-bold text-[var(--text)] dark:text-[var(--text)] dark:text-white/80">{m.senderDisplayName}</span>
                          <span className="font-mono">{formatShortTime(m.createdAt)}</span>
                          {m.editedAt && !isDeleted && <span>(edited)</span>}
                        </div>

                        {m.replyTo && !isDeleted && (
                          <div className="rounded-xl border-l-2 border-purple-400 bg-[var(--bg)] dark:bg-white/[0.04] px-2.5 py-1 text-left text-[11px] text-[var(--muted)] dark:text-[var(--text)] dark:text-white/65 max-w-full">
                            <span className="font-bold text-purple-700 dark:text-purple-300">{m.replyTo.senderDisplayName}: </span>
                            <span className="truncate">{m.replyTo.content || "Image"}</span>
                          </div>
                        )}

                        <div
                          className={`relative rounded-2xl px-3.5 py-2.5 text-sm text-left break-words border ${
                            isDeleted
                              ? "border-[var(--border)] dark:border-white/10 bg-white/[0.02] italic text-[var(--muted)] dark:text-white/45"
                              : isMine
                                ? "border-purple-400/45 bg-purple-600/25 text-white"
                                : "border-[var(--border)] dark:border-white/10 bg-[var(--bg)] dark:bg-white/[0.05] text-[var(--text)] dark:text-white/90"
                          }`}
                        >
                          {isDeleted ? (
                            "Message deleted"
                          ) : (
                            <>
                              {m.imageData && (
                                <button
                                  type="button"
                                  onClick={() => setLightboxImage(m.imageData)}
                                  className="block mb-2 rounded-xl overflow-hidden border border-[var(--border)] dark:border-white/15"
                                >
                                  <img
                                    src={m.imageData}
                                    alt="Attachment"
                                    className="max-h-64 max-w-full object-contain"
                                  />
                                </button>
                              )}
                              {m.content && <p className="whitespace-pre-wrap">{m.content}</p>}
                            </>
                          )}
                        </div>

                        {/* Reactions */}
                        {m.reactions.length > 0 && !isDeleted && (
                          <div className="flex flex-wrap gap-1">
                            {m.reactions.map((r) => (
                              <button
                                key={r.emoji}
                                type="button"
                                onClick={() => void handleToggleReaction(m.id, r.emoji)}
                                className={`px-2 py-0.5 rounded-full text-[11px] border transition ${
                                  r.reactedByMe
                                    ? "border-purple-400 bg-purple-500/25 text-white"
                                    : "border-[var(--border)] dark:border-white/10 bg-white/5 text-[var(--muted)] dark:text-white/75"
                                }`}
                              >
                                {r.emoji} {r.count}
                              </button>
                            ))}
                          </div>
                        )}

                        {/* Message Hover Actions */}
                        {!isDeleted && (
                          <div className="relative opacity-0 group-hover:opacity-100 focus-within:opacity-100 flex items-center gap-1 transition-opacity">
                            <button
                              type="button"
                              onClick={() => setReactPickerMsgId((id) => (id === m.id ? null : m.id))}
                              className="p-1 rounded-lg hover:bg-white/10 text-[var(--muted)] dark:text-white/55 hover:text-white"
                              title="React"
                            >
                              <Smile className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setReplyTarget(m);
                                setEditingMsg(null);
                              }}
                              className="p-1 rounded-lg hover:bg-white/10 text-[var(--muted)] dark:text-white/55 hover:text-white"
                              title="Reply"
                            >
                              <CornerUpLeft className="w-3.5 h-3.5" />
                            </button>
                            {isMine ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingMsg(m);
                                    setInputText(m.content);
                                    setReplyTarget(null);
                                  }}
                                  className="p-1 rounded-lg hover:bg-white/10 text-[var(--muted)] dark:text-white/55 hover:text-white"
                                  title="Edit"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteMsg(m.id)}
                                  className="p-1 rounded-lg hover:bg-white/10 text-[var(--muted)] dark:text-white/55 hover:text-red-400"
                                  title="Delete"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setReportMessageId(m.id);
                                  setReportOpen(true);
                                }}
                                className="p-1 rounded-lg hover:bg-white/10 text-[var(--muted)] dark:text-white/55 hover:text-amber-400"
                                title="Report message"
                              >
                                <Flag className="w-3.5 h-3.5" />
                              </button>
                            )}

                            {reactPickerMsgId === m.id && (
                              <div className="absolute bottom-7 z-20 flex items-center gap-1 rounded-xl border border-purple-500/40 bg-[#120b24] p-1.5 shadow-xl">
                                {QUICK_EMOJIS.map((em) => (
                                  <button
                                    key={em}
                                    type="button"
                                    onClick={() => void handleToggleReaction(m.id, em)}
                                    className="px-1.5 py-0.5 rounded hover:bg-white/10 text-sm"
                                  >
                                    {em}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        )}

                        {/* Read Receipt */}
                        {isMine && lastReadOwnMessageId === m.id && (
                          <div className="flex items-center gap-1 text-[10px] font-mono text-purple-700 dark:text-purple-300">
                            <CheckCheck className="w-3 h-3" />
                            <span>Seen</span>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
              {peerTyping && (
                <div className="text-xs font-mono text-purple-700 dark:text-purple-300/80 animate-pulse">
                  {activeConv.peerDisplayName} is typing…
                </div>
              )}
              <div ref={chatEndRef} />
            </div>

            {/* Blocked Banner or Message Composer */}
            {activeConv.blockedByMe || activeConv.blockedMe ? (
              <div className="p-4 border-t border-purple-500/20 bg-red-500/10 text-center text-xs text-red-200 flex items-center justify-center gap-3">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span>
                  {activeConv.blockedByMe
                    ? "You blocked this player. Unblock them to send messages."
                    : "You cannot send messages to this player."}
                </span>
                {activeConv.blockedByMe && (
                  <button
                    type="button"
                    onClick={() => void handleToggleBlock(activeConv.peerUserId, true)}
                    className="px-3 py-1 rounded-lg border border-white/20 bg-white/10 text-white font-bold"
                  >
                    Unblock
                  </button>
                )}
              </div>
            ) : (
              <form onSubmit={handleSend} className="p-3.5 border-t border-purple-500/20 bg-[var(--surface)] dark:bg-[#0b0715] space-y-2">
                {(replyTarget || editingMsg) && (
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-purple-500/30 bg-purple-500/10 px-3 py-1.5 text-xs">
                    <span className="truncate text-purple-700 dark:text-purple-200">
                      {editingMsg
                        ? `Editing message`
                        : `Replying to ${replyTarget?.senderDisplayName}: ${replyTarget?.content || "Image"}`}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setReplyTarget(null);
                        setEditingMsg(null);
                        if (editingMsg) setInputText("");
                      }}
                      className="p-0.5 text-[var(--muted)] dark:text-white/60 hover:text-white"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {imagePreview && (
                  <div className="relative inline-block rounded-xl overflow-hidden border border-purple-400/40">
                    <img src={imagePreview} alt="Upload preview" className="h-20 object-cover" />
                    <button
                      type="button"
                      onClick={() => setImagePreview(null)}
                      className="absolute top-1 right-1 p-1 rounded-full bg-black/75 text-white"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                )}

                <div className="flex items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    className="hidden"
                    onChange={handleImagePick}
                  />
                  {!editingMsg && (
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="p-2.5 rounded-xl border border-[var(--border)] dark:border-white/10 bg-white/5 hover:border-purple-400/50 text-[var(--muted)] dark:text-white/75 hover:text-white transition"
                      title="Attach image"
                      aria-label="Attach image"
                    >
                      <ImageIcon className="w-4 h-4" />
                    </button>
                  )}

                  <input
                    type="text"
                    value={inputText}
                    onChange={(e) => handleInputChange(e.target.value)}
                    placeholder={`Message ${activeConv.peerDisplayName}...`}
                    maxLength={2000}
                    className="ctp-input flex-1 text-sm !bg-black/40 !border-purple-500/30"
                  />

                  <button
                    type="submit"
                    disabled={sending || (!inputText.trim() && !imagePreview)}
                    className="btn fx-26 !py-2.5 !px-4 !rounded-xl !text-xs font-bold disabled:opacity-45"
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
                      {editingMsg ? <Check className="w-4 h-4" /> : <Send className="w-4 h-4" />}
                      <span className="hidden sm:inline">{editingMsg ? "Save" : "Send"}</span>
                    </span>
                  </button>
                </div>
              </form>
            )}
          </>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3">
            <MessageSquare className="w-12 h-12 text-purple-400/75" />
            <h2 className="text-xl font-black text-[var(--text)] dark:text-white">Select a Conversation</h2>
            <p className="text-sm text-[var(--muted)] dark:text-[var(--text)] dark:text-white/60 max-w-md">
              Choose a friend from your inbox or start a new private message.
            </p>
            <button
              type="button"
              onClick={() => void openNewDmModal()}
              className="btn fx-26 !rounded-xl !px-5 !py-2.5 !text-xs font-bold"
              style={
                {
                  "--bink": "#8b5cf6",
                  "--bsurf": "#130d24",
                  color: "#ffffff",
                  borderColor: "rgba(168,85,247,0.6)",
                } as React.CSSProperties
              }
            >
              <span className="btn-label inline-flex items-center gap-2">
                <Plus className="w-4 h-4" />
                Start New Conversation
              </span>
            </button>
          </div>
        )}
      </main>

      {/* RIGHT PANEL — OPTIONAL PROFILE & SAFETY DETAILS */}
      {activeConv && detailsOpen && (
        <aside className="hidden lg:flex flex-col w-72 shrink-0 bg-[var(--surface)] dark:bg-[#0c0817] border-l border-purple-500/20 p-5 space-y-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-mono uppercase tracking-widest text-purple-700 dark:text-purple-300/80">
              Player Details
            </span>
            <button
              type="button"
              onClick={() => setDetailsOpen(false)}
              className="p-1 rounded-lg hover:bg-white/10 text-[var(--muted)] dark:text-white/60"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="rounded-2xl border border-purple-500/25 bg-black/30 p-4 text-center space-y-2.5">
            <div className="flex justify-center">
              <PixelAvatarBadge avatarKey={activeConv.peerAvatarKey} size={64} />
            </div>
            <div className="font-black text-base text-[var(--text)] dark:text-white">{activeConv.peerDisplayName}</div>
            <div className="text-xs font-mono text-purple-700 dark:text-purple-300">#{activeConv.peerPlayerId}</div>
            <div className="inline-flex items-center gap-1.5 text-xs text-[var(--muted)] dark:text-[var(--text)] dark:text-white/65">
              <span
                className={`w-2 h-2 rounded-full ${
                  activeConv.peerOnline ? "bg-emerald-400" : "bg-zinc-500"
                }`}
              />
              {activeConv.peerOnline ? "Online now" : "Offline"}
            </div>
          </div>

          <div className="space-y-2">
            <Link
              to="/friends"
              className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--border)] dark:border-white/10 bg-white/5 hover:border-purple-400/50 text-xs font-bold flex items-center gap-2 transition"
            >
              <UserCheck className="w-4 h-4 text-purple-400" />
              View Friends List
            </Link>

            <button
              type="button"
              onClick={() => void handleToggleBlock(activeConv.peerUserId, activeConv.blockedByMe)}
              className={`w-full px-3.5 py-2.5 rounded-xl border text-xs font-bold flex items-center gap-2 transition ${
                activeConv.blockedByMe
                  ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-200"
                  : "border-red-500/35 bg-red-500/10 text-red-200 hover:bg-red-500/20"
              }`}
            >
              <Ban className="w-4 h-4" />
              {activeConv.blockedByMe ? "Unblock Player" : "Block Player"}
            </button>

            <button
              type="button"
              onClick={() => {
                setReportMessageId(null);
                setReportOpen(true);
              }}
              className="w-full px-3.5 py-2.5 rounded-xl border border-amber-500/35 bg-amber-500/10 hover:bg-amber-500/20 text-amber-200 text-xs font-bold flex items-center gap-2 transition"
            >
              <Flag className="w-4 h-4" />
              Report Player
            </button>
          </div>
        </aside>
      )}

      {/* Start New Conversation Modal */}
      {newDmOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="ctp-card w-full max-w-md p-6 space-y-4 border border-purple-500/40 shadow-[0_0_50px_rgba(139,92,246,0.28)]">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-black text-[var(--text)] dark:text-white">Start New Conversation</h2>
              <button type="button" onClick={() => setNewDmOpen(false)} className="p-1 text-[var(--muted)] dark:text-white/60">
                <X className="w-5 h-5" />
              </button>
            </div>
            <input
              type="search"
              value={friendSearch}
              onChange={(e) => setFriendSearch(e.target.value)}
              placeholder="Filter friends..."
              className="ctp-input w-full text-sm"
            />
            <div className="max-h-64 overflow-y-auto space-y-1.5">
              {filteredFriends.length === 0 ? (
                <div className="text-center py-6 text-xs text-[var(--muted)] dark:text-[var(--text)] dark:text-white/55">
                  No friends found. Add friends in Friends &amp; Community first.
                </div>
              ) : (
                filteredFriends.map((f) => (
                  <button
                    key={f.userId}
                    type="button"
                    onClick={() => void startConversationWith(f.userId)}
                    className="w-full p-2.5 rounded-xl border border-[var(--border)] dark:border-white/10 hover:border-purple-400/50 bg-[var(--bg)] dark:bg-white/[0.03] flex items-center justify-between gap-3 transition"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <PixelAvatarBadge avatarKey={f.avatarKey} size={34} />
                      <div className="text-left min-w-0">
                        <div className="text-xs font-bold text-[var(--text)] dark:text-white truncate">{f.displayName}</div>
                        <div className="text-[10px] font-mono text-[var(--muted)] dark:text-[var(--text)] dark:text-white/50">#{f.playerId}</div>
                      </div>
                    </div>
                    <span className={`text-[10px] font-mono ${f.online ? "text-emerald-400" : "text-zinc-500"}`}>
                      {f.online ? "Online" : "Offline"}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Report Modal */}
      {reportOpen && activeConv && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="ctp-card w-full max-w-md p-6 space-y-4 border border-amber-500/40">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-black text-[var(--text)] dark:text-white">Report Inappropriate Content</h2>
              <button type="button" onClick={() => setReportOpen(false)} className="p-1 text-[var(--muted)] dark:text-white/60">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmitReport} className="space-y-3">
              <p className="text-xs text-[var(--muted)] dark:text-[var(--text)] dark:text-white/65">
                Reporting {activeConv.peerDisplayName}
                {reportMessageId ? " for a specific message." : "."}
              </p>
              <textarea
                rows={3}
                required
                minLength={3}
                maxLength={500}
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                placeholder="Describe the issue..."
                className="ctp-input w-full text-sm"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setReportOpen(false)}
                  className="px-4 py-2 rounded-xl border border-[var(--border)] dark:border-white/15 text-xs font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingReport}
                  className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold"
                >
                  {submittingReport ? "Submitting…" : "Submit Report"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Image Lightbox */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-[60] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setLightboxImage(null)}
        >
          <img
            src={lightboxImage}
            alt="Full attachment"
            className="max-h-[90vh] max-w-[92vw] rounded-2xl border border-purple-500/40"
          />
        </div>
      )}
    </div>
  );
}
