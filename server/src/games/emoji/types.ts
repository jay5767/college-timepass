import type { RoomPlayer } from "@ctp/shared";

export type EmojiCategory =
  | "Movies"
  | "Bollywood"
  | "Characters"
  | "Phrases & Idioms"
  | "Songs"
  | "Objects"
  | "Places"
  | "Food";

export type EmojiDifficultySetting = "easy" | "medium" | "hard" | "ramp";
export type EmojiAnswerMode = "type" | "options";
export type EmojiHintKind = "emoji_meaning";

export interface EmojiPuzzle {
  id: string;
  emojis: string;
  answer: string;
  aliases: string[];
  category: EmojiCategory;
  difficulty: 1 | 2 | 3;
  hintText: string;
  explanation: string;
}

export interface EmojiSettings {
  rounds: number;
  timePerPuzzle: number;
  categories: string[];
  difficulty: EmojiDifficultySetting;
  answerMode?: EmojiAnswerMode;
  hintsEnabled: boolean;
}

export interface EmojiSolverEntry {
  playerId: string;
  solvedAtMs: number;
  elapsedMs: number;
  isFirst: boolean;
  points: number;
}

export interface EmojiRoundReveal {
  puzzleId: string;
  emojis: string;
  answer: string;
  aliases: string[];
  category: EmojiCategory;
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

export interface EmojiGameState {
  players: RoomPlayer[];
  settings: EmojiSettings;
  deck: EmojiPuzzle[];
  roundIdx: number;
  phase: "INTRO" | "SOLVE" | "REVEAL";
  phaseStartedAt: number;
  phaseDeadline: number | null;
  phaseTotalSec: number;

  solvers: Record<string, EmojiSolverEntry>;
  solveOrder: string[];
  currentOptions: string[] | null;
  optionPicks: Record<string, number>;
  hintsUsedByPlayer: Record<string, EmojiHintKind[]>;
  guessFeedbackByPlayer: Record<
    string,
    { status: "close" | "wrong"; message: string; at: number }
  >;

  scores: Record<string, number>;
  solvedCount: Record<string, number>;
  firstSolveCount: Record<string, number>;
  totalSolveMs: Record<string, number>;
  lastReveal: EmojiRoundReveal | null;
}
