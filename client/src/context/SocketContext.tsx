import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { io, type Socket } from "socket.io-client";
import {
  SOCKET_EVENTS,
  normalizeRoomCode,
  type ChatMessage,
  type ClientToServerEvents,
  type ReactionBurst,
  type RoomAck,
  type RoomSnapshot,
  type ServerToClientEvents,
  type SimpleAck,
} from "@ctp/shared";
import { useToast } from "../components/Toast";
import { SERVER_URL } from "../utils/api";

type AppSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

export interface FriendRoomInvite {
  inviteId: string;
  roomCode: string;
  gameId: string;
  gameName: string;
  fromUserId: string;
  fromPlayerId: string;
  fromDisplayName: string;
  fromAvatarKey: string;
  createdAt: string;
}

interface SocketContextValue {
  connected: boolean;
  room: RoomSnapshot | null;
  reactions: ReactionBurst[];
  roomInvites: FriendRoomInvite[];
  dismissRoomInvite: (inviteId: string) => void;
  clockOffsetMs: number;
  getServerNow: () => number;
  createRoom: (nickname: string, gameId: string, avatarId?: string) => Promise<RoomAck>;
  joinRoom: (code: string, nickname: string, avatarId?: string) => Promise<RoomAck>;
  reconnectRoom: (code: string) => Promise<RoomAck | null>;
  leaveRoom: () => Promise<void>;
  selectGame: (gameId: string) => Promise<SimpleAck>;
  updateSettings: (settings: Record<string, unknown>) => Promise<SimpleAck>;
  updateAvatar: (avatarId: string) => Promise<SimpleAck>;
  toggleReady: (ready: boolean) => Promise<SimpleAck>;
  kickPlayer: (targetPlayerId: string) => Promise<SimpleAck>;
  startGame: () => Promise<SimpleAck>;
  playAgain: () => Promise<SimpleAck>;
  backToLobby: () => Promise<SimpleAck>;
  sendChat: (text: string) => Promise<SimpleAck>;
  sendReaction: (emoji: string) => void;
  sendGameAction: (type: string, payload?: unknown) => Promise<SimpleAck>;
  clearRoomState: () => void;
  subscribeGroupChat: (
    groupId: string,
    handlers: {
      onMessage?: (msg: unknown) => void;
      onUpdated?: (msg: unknown) => void;
      onDeleted?: (data: { groupId: string; messageId: string }) => void;
      onReaction?: (data: {
        groupId: string;
        messageId: string;
        actorUserId: string;
        reactions: Array<{ emoji: string; count: number }>;
      }) => void;
      onReconnectSync?: () => void;
    }
  ) => () => void;
  subscribeServersUpdated: (cb: () => void) => () => void;
  subscribeServerChat: (serverId: string, onMessage: (msg: unknown) => void) => () => void;
  subscribeServerChannelChat: (serverId: string, onMessage: (msg: unknown) => void) => () => void;
  subscribeVoiceUpdated: (cb: () => void) => () => void;
  emitVoiceJoin: (channelId: string) => void;
  emitVoiceLeave: (channelId: string) => void;
  subscribeDmEvents: (handlers: {
    conversationId?: string | null;
    onMessage?: (msg: unknown) => void;
    onEdited?: (msg: unknown) => void;
    onDeleted?: (data: { id: string; conversationId: string }) => void;
    onReaction?: (data: {
      conversationId: string;
      messageId: string;
      actorUserId: string;
      reactions: Array<{ emoji: string; count: number }>;
    }) => void;
    onRead?: (data: { conversationId: string; userId: string; readAt: string }) => void;
    onTyping?: (data: { conversationId: string; userId: string; isTyping: boolean }) => void;
    onUnread?: (data: { unreadCount: number; conversationId: string }) => void;
    onBlockChanged?: (data: { byUserId: string; blocked: boolean }) => void;
  }) => () => void;
  emitDmTyping: (conversationId: string, isTyping: boolean) => void;
  subscribeNotifications: (handlers: {
    onNew?: (data: { notification: unknown; unreadCount: number }) => void;
    onUnread?: (data: { unreadCount: number }) => void;
  }) => () => void;
}

const SocketContext = createContext<SocketContextValue | null>(null);

const SESSION_PREFIX = "ctp-session-";
export const LAST_ROOM_CODE_KEY = "ctp-last-room-code";
export const LAST_NICKNAME_KEY = "ctp-last-nickname";
export const LAST_AVATAR_KEY = "ctp-last-avatar";

export function getSavedSessionToken(code: string): string | null {
  return localStorage.getItem(`${SESSION_PREFIX}${normalizeRoomCode(code)}`);
}

export function getLastActiveRoomCode(): string | null {
  const code = localStorage.getItem(LAST_ROOM_CODE_KEY);
  if (!code) return null;
  const normalized = normalizeRoomCode(code);
  return getSavedSessionToken(normalized) ? normalized : null;
}

export function clearSavedRoomSession(code: string): void {
  const normalized = normalizeRoomCode(code);
  localStorage.removeItem(`${SESSION_PREFIX}${normalized}`);
  if (localStorage.getItem(LAST_ROOM_CODE_KEY) === normalized) {
    localStorage.removeItem(LAST_ROOM_CODE_KEY);
  }
}

function saveSessionToken(code: string, token: string): void {
  const normalized = normalizeRoomCode(code);
  localStorage.setItem(`${SESSION_PREFIX}${normalized}`, token);
  localStorage.setItem(LAST_ROOM_CODE_KEY, normalized);
}

function removeSessionToken(code: string): void {
  clearSavedRoomSession(code);
}

export function SocketProvider({ children }: { children: ReactNode }) {
  const { showToast } = useToast();
  const [connected, setConnected] = useState(false);
  const [room, setRoom] = useState<RoomSnapshot | null>(null);
  const [reactions, setReactions] = useState<ReactionBurst[]>([]);
  const [roomInvites, setRoomInvites] = useState<FriendRoomInvite[]>([]);
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const socketRef = useRef<AppSocket | null>(null);
  const roomRef = useRef<RoomSnapshot | null>(null);
  const reconnectingPromiseRef = useRef<Promise<RoomAck | null> | null>(null);
  roomRef.current = room;

  const measureClockOffset = useCallback((sock: AppSocket) => {
    const samples: number[] = [];
    let completed = 0;

    const pingOnce = () => {
      const sentAt = Date.now();
      sock.emit(SOCKET_EVENTS.CLOCK_PING, { clientSentAt: sentAt }, (res) => {
        const receivedAt = Date.now();
        const rtt = receivedAt - res.clientSentAt;
        const estimatedOffset = res.serverNow - (res.clientSentAt + rtt / 2);
        samples.push(estimatedOffset);
        completed++;
        if (completed < 3) {
          window.setTimeout(pingOnce, 20);
        } else {
          const sorted = [...samples].sort((a, b) => a - b);
          setClockOffsetMs(sorted[Math.floor(sorted.length / 2)] ?? 0);
        }
      });
    };

    pingOnce();
  }, []);

  useEffect(() => {
    if (SERVER_URL) {
      fetch(`${SERVER_URL}/api/health`).catch(() => {});
    }
    const sock: AppSocket = io(SERVER_URL || undefined, {
      transports: ["websocket", "polling"],
      withCredentials: true,
      autoConnect: true,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 500,
      reconnectionDelayMax: 4000,
      timeout: 20000,
    });
    socketRef.current = sock;

    sock.on("connect", () => {
      setConnected(true);
      measureClockOffset(sock);
      const currentRoom = roomRef.current;
      if (currentRoom) {
        const token = getSavedSessionToken(currentRoom.code);
        if (token) {
          const p = new Promise<RoomAck | null>((resolve) => {
            let done = false;
            const t = window.setTimeout(() => {
              if (!done) {
                done = true;
                resolve(null);
              }
            }, 8000);
            sock.emit(
              SOCKET_EVENTS.ROOM_RECONNECT,
              { code: currentRoom.code, sessionToken: token },
              (res) => {
                if (!done) {
                  done = true;
                  window.clearTimeout(t);
                  if (res.ok) {
                    setRoom(res.snapshot);
                  }
                  resolve(res);
                }
              }
            );
          }).finally(() => {
            if (reconnectingPromiseRef.current === p) {
              reconnectingPromiseRef.current = null;
            }
          });
          reconnectingPromiseRef.current = p;
        }
      }
    });

    sock.on("disconnect", () => {
      setConnected(false);
    });

    sock.on(SOCKET_EVENTS.ROOM_STATE, (snapshot) => {
      setRoom(snapshot);
    });

    sock.on(SOCKET_EVENTS.CHAT_MESSAGE, (msg: ChatMessage) => {
      setRoom((prev) => {
        if (!prev) return prev;
        if (prev.chat.some((m) => m.id === msg.id)) return prev;
        return { ...prev, chat: [...prev.chat.slice(-99), msg] };
      });
    });

    sock.on(SOCKET_EVENTS.REACTION_BURST, (burst) => {
      setReactions((prev) => [...prev.slice(-15), burst]);
      window.setTimeout(() => {
        setReactions((prev) => prev.filter((r) => r.id !== burst.id));
      }, 2950);
    });

    sock.on(SOCKET_EVENTS.ROOM_KICKED, ({ reason }) => {
      if (roomRef.current) {
        removeSessionToken(roomRef.current.code);
      }
      setRoom(null);
      showToast(reason, "error");
    });

    const onFriendInvite = (invite: FriendRoomInvite) => {
      setRoomInvites((prev) => [invite, ...prev.filter((i) => i.roomCode !== invite.roomCode)].slice(0, 4));
      showToast(`${invite.fromDisplayName} invited you to ${invite.gameName} (${invite.roomCode})`, "info");
    };
    sock.on("friend:room_invite" as never, onFriendInvite as never);

    sock.on(SOCKET_EVENTS.ROOM_ERROR, ({ message }) => {
      showToast(message, "error");
    });

    const syncInterval = window.setInterval(() => {
      if (sock.connected) measureClockOffset(sock);
    }, 30_000);

    return () => {
      window.clearInterval(syncInterval);
      sock.disconnect();
      socketRef.current = null;
    };
  }, [measureClockOffset, showToast]);

  const getServerNow = useCallback(() => Date.now() + clockOffsetMs, [clockOffsetMs]);

  const createRoom = useCallback(
    async (nickname: string, gameId: string, avatarId?: string): Promise<RoomAck> => {
      const sock = socketRef.current;
      if (!sock) return { ok: false, error: "Connecting to server..." };
      localStorage.setItem(LAST_NICKNAME_KEY, nickname.trim());
      if (avatarId) localStorage.setItem(LAST_AVATAR_KEY, avatarId);
      return new Promise((resolve) => {
        sock.emit(SOCKET_EVENTS.ROOM_CREATE, { nickname, gameId, avatarId }, (res) => {
          if (res.ok) {
            saveSessionToken(res.code, res.sessionToken);
            setRoom(res.snapshot);
          }
          resolve(res);
        });
      });
    },
    []
  );

  const joinRoom = useCallback(
    async (code: string, nickname: string, avatarId?: string): Promise<RoomAck> => {
      const sock = socketRef.current;
      if (!sock) return { ok: false, error: "Connecting to server..." };
      localStorage.setItem(LAST_NICKNAME_KEY, nickname.trim());
      if (avatarId) localStorage.setItem(LAST_AVATAR_KEY, avatarId);
      return new Promise((resolve) => {
        sock.emit(SOCKET_EVENTS.ROOM_JOIN, { code, nickname, avatarId }, (res) => {
          if (res.ok) {
            saveSessionToken(res.code, res.sessionToken);
            setRoom(res.snapshot);
          }
          resolve(res);
        });
      });
    },
    []
  );

  const reconnectRoom = useCallback(async (code: string): Promise<RoomAck | null> => {
    const sock = socketRef.current;
    const token = getSavedSessionToken(code);
    if (!sock || !token) return null;
    return new Promise((resolve) => {
      sock.emit(SOCKET_EVENTS.ROOM_RECONNECT, { code, sessionToken: token }, (res) => {
        if (res.ok) {
          setRoom(res.snapshot);
        } else {
          removeSessionToken(code);
        }
        resolve(res);
      });
    });
  }, []);

  const leaveRoom = useCallback(async () => {
    const sock = socketRef.current;
    const code = roomRef.current?.code;
    if (code) removeSessionToken(code);
    setRoom(null);
    if (!sock) return;
    await new Promise<void>((resolve) => {
      sock.emit(SOCKET_EVENTS.ROOM_LEAVE, () => resolve());
    });
  }, []);

  const emitSimple = useCallback(
    async <T extends unknown[]>(
      fn: (sock: AppSocket, cb: (res: SimpleAck) => void, ...args: T) => void,
      ...args: T
    ): Promise<SimpleAck> => {
      if (reconnectingPromiseRef.current) {
        try {
          await reconnectingPromiseRef.current;
        } catch {
          // ignore
        }
      }
      const sock = socketRef.current;
      if (!sock || !sock.connected) {
        return { ok: false, error: "Disconnected from server. Reconnecting..." };
      }

      const runOnce = (): Promise<SimpleAck> =>
        new Promise((resolve) => {
          let settled = false;
          const timer = window.setTimeout(() => {
            if (!settled) {
              settled = true;
              resolve({ ok: false, error: "Request timed out. Check connection." });
            }
          }, 10000);
          fn(
            sock,
            (res) => {
              if (!settled) {
                settled = true;
                window.clearTimeout(timer);
                resolve(res);
              }
            },
            ...args
          );
        });

      const first = await runOnce();
      if (!first.ok && first.error === "Not in a room." && roomRef.current && sock.connected) {
        const token = getSavedSessionToken(roomRef.current.code);
        if (token) {
          const reconRes = await new Promise<RoomAck | null>((resolve) => {
            let done = false;
            const t = window.setTimeout(() => {
              if (!done) {
                done = true;
                resolve(null);
              }
            }, 6000);
            sock.emit(
              SOCKET_EVENTS.ROOM_RECONNECT,
              { code: roomRef.current!.code, sessionToken: token },
              (res) => {
                if (!done) {
                  done = true;
                  window.clearTimeout(t);
                  if (res.ok) setRoom(res.snapshot);
                  resolve(res);
                }
              }
            );
          });
          if (reconRes?.ok) {
            return runOnce();
          }
        }
      }
      return first;
    },
    []
  );

  const selectGame = useCallback(
    (gameId: string) =>
      emitSimple((s, cb) => s.emit(SOCKET_EVENTS.ROOM_SELECT_GAME, { gameId }, cb)),
    [emitSimple]
  );

  const updateSettings = useCallback(
    (settings: Record<string, unknown>) =>
      emitSimple((s, cb) => s.emit(SOCKET_EVENTS.ROOM_UPDATE_SETTINGS, { settings }, cb)),
    [emitSimple]
  );

  const updateAvatar = useCallback(
    (avatarId: string) => {
      localStorage.setItem(LAST_AVATAR_KEY, avatarId);
      return emitSimple((s, cb) => s.emit(SOCKET_EVENTS.ROOM_UPDATE_AVATAR, { avatarId }, cb));
    },
    [emitSimple]
  );

  const toggleReady = useCallback(
    (ready: boolean) =>
      emitSimple((s, cb) => s.emit(SOCKET_EVENTS.ROOM_TOGGLE_READY, { ready }, cb)),
    [emitSimple]
  );

  const kickPlayer = useCallback(
    (targetPlayerId: string) =>
      emitSimple((s, cb) => s.emit(SOCKET_EVENTS.ROOM_KICK, { targetPlayerId }, cb)),
    [emitSimple]
  );

  const startGame = useCallback(
    () => emitSimple((s, cb) => s.emit(SOCKET_EVENTS.ROOM_START_GAME, cb)),
    [emitSimple]
  );

  const playAgain = useCallback(
    () => emitSimple((s, cb) => s.emit(SOCKET_EVENTS.ROOM_PLAY_AGAIN, cb)),
    [emitSimple]
  );

  const backToLobby = useCallback(
    () => emitSimple((s, cb) => s.emit(SOCKET_EVENTS.ROOM_BACK_TO_LOBBY, cb)),
    [emitSimple]
  );

  const sendChat = useCallback(
    (text: string) => emitSimple((s, cb) => s.emit(SOCKET_EVENTS.CHAT_SEND, { text }, cb)),
    [emitSimple]
  );

  const sendReaction = useCallback((emoji: string) => {
    socketRef.current?.emit(SOCKET_EVENTS.REACTION_SEND, { emoji });
  }, []);

  const sendGameAction = useCallback(
    (type: string, payload?: unknown) =>
      emitSimple((s, cb) => s.emit(SOCKET_EVENTS.GAME_ACTION, { type, payload }, cb)),
    [emitSimple]
  );

  const clearRoomState = useCallback(() => setRoom(null), []);
  const dismissRoomInvite = useCallback((inviteId: string) => {
    setRoomInvites((prev) => prev.filter((i) => i.inviteId !== inviteId));
  }, []);

  const subscribeGroupChat = useCallback(
    (
      groupId: string,
      handlers: {
        onMessage?: (msg: unknown) => void;
        onUpdated?: (msg: unknown) => void;
        onDeleted?: (data: { groupId: string; messageId: string }) => void;
        onReaction?: (data: {
          groupId: string;
          messageId: string;
          actorUserId: string;
          reactions: Array<{ emoji: string; count: number }>;
        }) => void;
        onReconnectSync?: () => void;
      }
    ) => {
      const sock = socketRef.current as unknown as {
        connected: boolean;
        emit: (ev: string, data: unknown) => void;
        on: (ev: string, fn: (data: never) => void) => void;
        off: (ev: string, fn: (data: never) => void) => void;
      } | null;
      if (!sock) return () => {};

      const join = () => {
        sock.emit("group_chat:join", { groupId });
      };
      if (sock.connected) join();

      const onConn = () => {
        join();
        handlers.onReconnectSync?.();
      };
      const onMsg = (d: never) => handlers.onMessage?.(d);
      const onUpd = (d: never) => handlers.onUpdated?.(d);
      const onDel = (d: never) => handlers.onDeleted?.(d);
      const onReact = (d: never) => handlers.onReaction?.(d);

      sock.on("connect", onConn);
      sock.on("group_chat:message", onMsg);
      sock.on("group_chat:updated", onUpd);
      sock.on("group_chat:deleted", onDel);
      sock.on("group_chat:reaction", onReact);

      return () => {
        sock.emit("group_chat:leave", { groupId });
        sock.off("connect", onConn);
        sock.off("group_chat:message", onMsg);
        sock.off("group_chat:updated", onUpd);
        sock.off("group_chat:deleted", onDel);
        sock.off("group_chat:reaction", onReact);
      };
    },
    []
  );

  const subscribeServersUpdated = useCallback((cb: () => void) => {
    const sock = socketRef.current as unknown as {
      on: (ev: string, fn: () => void) => void;
      off: (ev: string, fn: () => void) => void;
    } | null;
    if (!sock) return () => {};
    sock.on("servers:updated", cb);
    return () => sock.off("servers:updated", cb);
  }, []);

  const subscribeServerChat = useCallback((serverId: string, onMessage: (msg: unknown) => void) => {
    const sock = socketRef.current as unknown as {
      connected: boolean;
      emit: (ev: string, data: unknown) => void;
      on: (ev: string, fn: (data: never) => void) => void;
      off: (ev: string, fn: (data: never) => void) => void;
    } | null;
    if (!sock) return () => {};
    const join = () => sock.emit("server_chat:join", { serverId });
    if (sock.connected) join();
    const onMsg = (d: never) => onMessage(d);
    sock.on("connect", join);
    sock.on("server_chat:message", onMsg);
    return () => {
      sock.emit("server_chat:leave", { serverId });
      sock.off("connect", join);
      sock.off("server_chat:message", onMsg);
    };
  }, []);

  const subscribeServerChannelChat = useCallback((serverId: string, onMessage: (msg: unknown) => void) => {
    const sock = socketRef.current as unknown as {
      connected: boolean;
      emit: (ev: string, data: unknown) => void;
      on: (ev: string, fn: (data: never) => void) => void;
      off: (ev: string, fn: (data: never) => void) => void;
    } | null;
    if (!sock) return () => {};
    const join = () => sock.emit("server_chat:join", { serverId });
    if (sock.connected) join();
    const onMsg = (d: never) => onMessage(d);
    sock.on("connect", join);
    sock.on("server_channel_chat:message", onMsg);
    return () => {
      sock.emit("server_chat:leave", { serverId });
      sock.off("connect", join);
      sock.off("server_channel_chat:message", onMsg);
    };
  }, []);

  const subscribeVoiceUpdated = useCallback((cb: () => void) => {
    const sock = socketRef.current as unknown as {
      on: (ev: string, fn: () => void) => void;
      off: (ev: string, fn: () => void) => void;
    } | null;
    if (!sock) return () => {};
    sock.on("voice:updated", cb);
    return () => sock.off("voice:updated", cb);
  }, []);

  const emitVoiceJoin = useCallback((channelId: string) => {
    const sock = socketRef.current as unknown as {
      connected: boolean;
      emit: (ev: string, data: unknown) => void;
    } | null;
    if (sock?.connected) {
      sock.emit("voice:join", { channelId });
    }
  }, []);

  const emitVoiceLeave = useCallback((channelId: string) => {
    const sock = socketRef.current as unknown as {
      connected: boolean;
      emit: (ev: string, data: unknown) => void;
    } | null;
    if (sock?.connected) {
      sock.emit("voice:leave", { channelId });
    }
  }, []);

  const subscribeDmEvents = useCallback(
    (handlers: {
      conversationId?: string | null;
      onMessage?: (msg: unknown) => void;
      onEdited?: (msg: unknown) => void;
      onDeleted?: (data: { id: string; conversationId: string }) => void;
      onReaction?: (data: {
        conversationId: string;
        messageId: string;
        actorUserId: string;
        reactions: Array<{ emoji: string; count: number }>;
      }) => void;
      onRead?: (data: { conversationId: string; userId: string; readAt: string }) => void;
      onTyping?: (data: { conversationId: string; userId: string; isTyping: boolean }) => void;
      onUnread?: (data: { unreadCount: number; conversationId: string }) => void;
      onBlockChanged?: (data: { byUserId: string; blocked: boolean }) => void;
    }) => {
      const sock = socketRef.current as unknown as {
        connected: boolean;
        emit: (ev: string, data: unknown) => void;
        on: (ev: string, fn: (data: never) => void) => void;
        off: (ev: string, fn: (data: never) => void) => void;
      } | null;
      if (!sock) return () => {};

      const join = () => {
        if (handlers.conversationId) {
          sock.emit("dm:join", { conversationId: handlers.conversationId });
        }
      };
      if (sock.connected) join();

      const onMsg = (d: never) => handlers.onMessage?.(d);
      const onEd = (d: never) => handlers.onEdited?.(d);
      const onDel = (d: never) => handlers.onDeleted?.(d);
      const onReact = (d: never) => handlers.onReaction?.(d);
      const onRead = (d: never) => handlers.onRead?.(d);
      const onTyp = (d: never) => handlers.onTyping?.(d);
      const onUnr = (d: never) => handlers.onUnread?.(d);
      const onBlk = (d: never) => handlers.onBlockChanged?.(d);

      sock.on("connect", join);
      sock.on("dm:message", onMsg);
      sock.on("dm:edited", onEd);
      sock.on("dm:deleted", onDel);
      sock.on("dm:reaction", onReact);
      sock.on("dm:read", onRead);
      sock.on("dm:typing", onTyp);
      sock.on("dm:unread", onUnr);
      sock.on("dm:block_changed", onBlk);

      return () => {
        if (handlers.conversationId) {
          sock.emit("dm:leave", { conversationId: handlers.conversationId });
        }
        sock.off("connect", join);
        sock.off("dm:message", onMsg);
        sock.off("dm:edited", onEd);
        sock.off("dm:deleted", onDel);
        sock.off("dm:reaction", onReact);
        sock.off("dm:read", onRead);
        sock.off("dm:typing", onTyp);
        sock.off("dm:unread", onUnr);
        sock.off("dm:block_changed", onBlk);
      };
    },
    []
  );

  const emitDmTyping = useCallback((conversationId: string, isTyping: boolean) => {
    const sock = socketRef.current as unknown as {
      connected: boolean;
      emit: (ev: string, data: unknown) => void;
    } | null;
    if (sock?.connected && conversationId) {
      sock.emit("dm:typing", { conversationId, isTyping });
    }
  }, []);

  const subscribeNotifications = useCallback(
    (handlers: {
      onNew?: (data: { notification: unknown; unreadCount: number }) => void;
      onUnread?: (data: { unreadCount: number }) => void;
    }) => {
      const sock = socketRef.current as unknown as {
        on: (ev: string, fn: (data: never) => void) => void;
        off: (ev: string, fn: (data: never) => void) => void;
      } | null;
      if (!sock) return () => {};
      const onNew = (d: never) => handlers.onNew?.(d);
      const onUnread = (d: never) => handlers.onUnread?.(d);
      sock.on("notification:new", onNew);
      sock.on("notification:unread", onUnread);
      return () => {
        sock.off("notification:new", onNew);
        sock.off("notification:unread", onUnread);
      };
    },
    []
  );

  const value = useMemo(
    () => ({
      connected,
      room,
      reactions,
      roomInvites,
      dismissRoomInvite,
      clockOffsetMs,
      getServerNow,
      createRoom,
      joinRoom,
      reconnectRoom,
      leaveRoom,
      selectGame,
      updateSettings,
      updateAvatar,
      toggleReady,
      kickPlayer,
      startGame,
      playAgain,
      backToLobby,
      sendChat,
      sendReaction,
      sendGameAction,
      clearRoomState,
      subscribeGroupChat,
      subscribeServersUpdated,
      subscribeServerChat,
      subscribeServerChannelChat,
      subscribeVoiceUpdated,
      emitVoiceJoin,
      emitVoiceLeave,
      subscribeDmEvents,
      emitDmTyping,
      subscribeNotifications,
    }),
    [
      connected,
      room,
      reactions,
      roomInvites,
      dismissRoomInvite,
      clockOffsetMs,
      getServerNow,
      createRoom,
      joinRoom,
      reconnectRoom,
      leaveRoom,
      selectGame,
      updateSettings,
      updateAvatar,
      toggleReady,
      kickPlayer,
      startGame,
      playAgain,
      backToLobby,
      sendChat,
      sendReaction,
      sendGameAction,
      clearRoomState,
      subscribeGroupChat,
      subscribeServersUpdated,
      subscribeServerChat,
      subscribeServerChannelChat,
      subscribeVoiceUpdated,
      emitVoiceJoin,
      emitVoiceLeave,
      subscribeDmEvents,
      emitDmTyping,
      subscribeNotifications,
    ]
  );

  return <SocketContext.Provider value={value}>{children}</SocketContext.Provider>;
}

export function useSocket() {
  const ctx = useContext(SocketContext);
  if (!ctx) throw new Error("useSocket must be used inside SocketProvider");
  return ctx;
}
