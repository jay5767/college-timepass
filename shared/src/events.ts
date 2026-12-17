import type { ReactionBurst, RoomSnapshot } from "./registry.js";

export const SOCKET_EVENTS = {
  ROOM_CREATE: "room:create",
  ROOM_JOIN: "room:join",
  ROOM_RECONNECT: "room:reconnect",
  ROOM_LEAVE: "room:leave",
  ROOM_STATE: "room:state",
  ROOM_SELECT_GAME: "room:select_game",
  ROOM_UPDATE_SETTINGS: "room:update_settings",
  ROOM_UPDATE_AVATAR: "room:update_avatar",
  ROOM_TOGGLE_READY: "room:toggle_ready",
  ROOM_KICK: "room:kick",
  ROOM_START_GAME: "room:start_game",
  ROOM_PLAY_AGAIN: "room:play_again",
  ROOM_BACK_TO_LOBBY: "room:back_to_lobby",
  ROOM_KICKED: "room:kicked",
  ROOM_ERROR: "room:error",
  CHAT_SEND: "chat:send",
  CHAT_MESSAGE: "chat:message",
  REACTION_SEND: "reaction:send",
  REACTION_BURST: "reaction:burst",
  GAME_ACTION: "game:action",
  GAME_VIEW: "game:view",
  CLOCK_PING: "clock:ping",
} as const;

export type RoomAck =
  | { ok: true; code: string; sessionToken: string; playerId: string; snapshot: RoomSnapshot }
  | { ok: false; error: string };

export type SimpleAck = { ok: true } | { ok: false; error: string };

export type ClockPingAck = {
  clientSentAt: number;
  serverNow: number;
};

export interface ClientToServerEvents {
  [SOCKET_EVENTS.ROOM_CREATE]: (
    payload: { nickname: string; gameId: string; avatarId?: string },
    cb: (res: RoomAck) => void
  ) => void;
  [SOCKET_EVENTS.ROOM_JOIN]: (
    payload: { code: string; nickname: string; avatarId?: string },
    cb: (res: RoomAck) => void
  ) => void;
  [SOCKET_EVENTS.ROOM_RECONNECT]: (
    payload: { code: string; sessionToken: string },
    cb: (res: RoomAck) => void
  ) => void;
  [SOCKET_EVENTS.ROOM_LEAVE]: (cb?: (res: SimpleAck) => void) => void;
  [SOCKET_EVENTS.ROOM_SELECT_GAME]: (
    payload: { gameId: string },
    cb?: (res: SimpleAck) => void
  ) => void;
  [SOCKET_EVENTS.ROOM_UPDATE_SETTINGS]: (
    payload: { settings: Record<string, unknown> },
    cb?: (res: SimpleAck) => void
  ) => void;
  [SOCKET_EVENTS.ROOM_UPDATE_AVATAR]: (
    payload: { avatarId: string },
    cb?: (res: SimpleAck) => void
  ) => void;
  [SOCKET_EVENTS.ROOM_TOGGLE_READY]: (
    payload: { ready: boolean },
    cb?: (res: SimpleAck) => void
  ) => void;
  [SOCKET_EVENTS.ROOM_KICK]: (
    payload: { targetPlayerId: string },
    cb?: (res: SimpleAck) => void
  ) => void;
  [SOCKET_EVENTS.ROOM_START_GAME]: (cb?: (res: SimpleAck) => void) => void;
  [SOCKET_EVENTS.ROOM_PLAY_AGAIN]: (cb?: (res: SimpleAck) => void) => void;
  [SOCKET_EVENTS.ROOM_BACK_TO_LOBBY]: (cb?: (res: SimpleAck) => void) => void;
  [SOCKET_EVENTS.CHAT_SEND]: (
    payload: { text: string },
    cb?: (res: SimpleAck) => void
  ) => void;
  [SOCKET_EVENTS.REACTION_SEND]: (payload: { emoji: string }) => void;
  [SOCKET_EVENTS.GAME_ACTION]: (
    payload: { type: string; payload?: unknown },
    cb?: (res: SimpleAck) => void
  ) => void;
  [SOCKET_EVENTS.CLOCK_PING]: (
    payload: { clientSentAt: number },
    cb: (res: ClockPingAck) => void
  ) => void;
}

export interface ServerToClientEvents {
  [SOCKET_EVENTS.ROOM_STATE]: (snapshot: RoomSnapshot) => void;
  [SOCKET_EVENTS.GAME_VIEW]: (gameView: unknown) => void;
  [SOCKET_EVENTS.CHAT_MESSAGE]: (msg: import("./registry.js").ChatMessage) => void;
  [SOCKET_EVENTS.REACTION_BURST]: (burst: ReactionBurst) => void;
  [SOCKET_EVENTS.ROOM_KICKED]: (payload: { reason: string }) => void;
  [SOCKET_EVENTS.ROOM_ERROR]: (payload: { message: string }) => void;
}
