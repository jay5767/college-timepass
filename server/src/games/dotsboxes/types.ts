export interface PlayerColorSpec {
  name: string;
  hex: string;
}

export const DOTS_PLAYER_COLORS: readonly PlayerColorSpec[] = [
  { name: "Electric Blue", hex: "#2563EB" },
  { name: "Coral Red", hex: "#EF4444" },
  { name: "Emerald Green", hex: "#10B981" },
  { name: "Golden Yellow", hex: "#EAB308" },
  { name: "Purple", hex: "#8B5CF6" },
  { name: "Cyan", hex: "#06B6D4" },
  { name: "Orange", hex: "#F97316" },
  { name: "Pink", hex: "#EC4899" },
] as const;

export type BoardSizeKey = "4x4" | "5x5" | "6x6" | "7x7" | "8x8" | "9x9";
export type StartingPlayerMode = "random" | "host" | "order";
export type RoomVisibility = "private" | "public";

export interface DotsBoxesSettings {
  maxPlayers: 2 | 3 | 4 | 5 | 6 | 7 | 8;
  boardSize: BoardSizeKey;
  roomVisibility: RoomVisibility;
  startingPlayerMode: StartingPlayerMode;
  allowSpectators: boolean;
  turnTimerSec: 0 | 15 | 20 | 30 | 45;
}

export interface DotsBoxesPlayerState {
  playerId: string;
  nickname: string;
  initials: string;
  avatarId?: string;
  seatIndex: number;
  colorHex: string;
  colorName: string;
  score: number;
  currentChain: number;
  longestChain: number;
  connected: boolean;
}

export interface DotsLastMove {
  orientation: "h" | "v";
  r: number;
  c: number;
  playerId: string;
  capturedBoxes: Array<{ r: number; c: number }>;
  at: number;
}

export interface DotsBoxesState {
  settings: DotsBoxesSettings;
  hostId: string;
  rows: number;
  cols: number;
  /** (rows + 1) x cols horizontal lines storing drawer's playerId */
  hEdges: Array<Array<string | null>>;
  /** rows x (cols + 1) vertical lines storing drawer's playerId */
  vEdges: Array<Array<string | null>>;
  /** rows x cols boxes storing capturing playerId */
  boxes: Array<Array<string | null>>;
  playerOrder: string[];
  players: Record<string, DotsBoxesPlayerState>;
  activeTurnIndex: number;
  totalBoxes: number;
  capturedTotal: number;
  totalMoves: number;
  lastMove: DotsLastMove | null;
  turnDeadlineAt: number | null;
  phase: "PLAYING" | "GAME_OVER";
  winnerIds: string[];
  isTie: boolean;
}

export type DotsBoxesAction =
  | {
      type: "DRAW_LINE";
      playerId: string;
      orientation: "h" | "v";
      r: number;
      c: number;
    }
  | { type: "DISCONNECT"; playerId: string }
  | { type: "RECONNECT"; playerId: string }
  | { type: "TIMEOUT" };
