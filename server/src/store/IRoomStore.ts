import type {
  ChatMessage,
  GameResultSummary,
  RoomPlayer,
  RoomStatus,
  SessionScoreEntry,
} from "@ctp/shared";

export interface InternalPlayer extends RoomPlayer {
  sessionToken: string;
  socketId: string | null;
}

export interface RoomRecord {
  code: string;
  status: RoomStatus;
  selectedGameId: string;
  settings: Record<string, unknown>;
  players: InternalPlayer[];
  sessionScores: Map<string, SessionScoreEntry>;
  gameState: unknown | null;
  lastResult: GameResultSummary | null;
  chat: ChatMessage[];
  lastActivityAt: number;
  hostTransferDeadline: number | null;
}

export interface IRoomStore {
  get(code: string): RoomRecord | undefined;
  set(code: string, room: RoomRecord): void;
  delete(code: string): void;
  has(code: string): boolean;
  codes(): Set<string>;
  all(): RoomRecord[];
  purgeExpired(now: number, ttlMs: number): string[];
}
