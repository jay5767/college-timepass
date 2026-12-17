import type { RoomPlayer } from "@ctp/shared";

export type LogoCategory =
  | "Tech"
  | "Food & Drink"
  | "Fashion"
  | "Automotive"
  | "Entertainment"
  | "Retail"
  | "Finance"
  | "Sports"
  | "Social"
  | "India";

export type AnswerStyleSetting = "multiple_choice" | "typed" | "mixed";
export type ObscuringStyleSetting =
  | "none"
  | "blur"
  | "pixelate"
  | "zoom_out"
  | "partial_reveal"
  | "mixed";
export type ConcreteObscuringStyle =
  | "none"
  | "blur"
  | "pixelate"
  | "zoom_out"
  | "partial_reveal";
export type LogoDifficultySetting = "easy" | "medium" | "hard" | "mixed_ramp";
export type LogoHintKind = "category" | "pattern" | "first_letter" | "clear_step";

export interface LogoBrandRecord {
  id: string;
  name: string;
  aliases: string[];
  category: LogoCategory;
  difficulty: 1 | 2 | 3;
}

export interface LogoBrandLoaded extends LogoBrandRecord {
  svgPath: string;
  brandColor: string;
}

export interface LogoSettings {
  categories: string[];
  rounds: number;
  answerStyle: AnswerStyleSetting;
  obscuringStyle: ObscuringStyleSetting;
  timePerLogo: number;
  difficulty: LogoDifficultySetting;
  allowHints: boolean;
}

export interface PreparedLogoRound {
  brand: LogoBrandLoaded;
  mode: "multiple_choice" | "typed";
  obscuring: ConcreteObscuringStyle;
  options: [string, string, string, string] | null;
  correctOptionIndex: number | null;
  focalPoint: { x: number; y: number };
}

export interface LogoPlayerSubmission {
  playerId: string;
  correct: boolean;
  solvedAtMs: number;
  elapsedMs: number;
  clarity: number;
  points: number;
  attemptsUsed: number;
  chosenOptionIndex: number | null;
}

export interface LogoRoundOutcome {
  brandId: string;
  brandName: string;
  aliases: string[];
  category: LogoCategory;
  difficulty: 1 | 2 | 3;
  svgPath: string;
  brandColor: string;
  correctOptionIndex: number | null;
  correctPlayerIds: string[];
  pointsGained: Record<string, number>;
  clarityByPlayer: Record<string, number>;
  elapsedMsByPlayer: Record<string, number>;
  chosenOptionByPlayer: Record<string, number | null>;
}

export interface LogoGameState {
  players: RoomPlayer[];
  settings: LogoSettings;
  deck: PreparedLogoRound[];
  roundIdx: number;
  phase: "INTRO" | "GUESS" | "REVEAL";
  phaseStartedAt: number;
  phaseDeadline: number | null;
  phaseTotalSec: number;

  submissions: Record<string, LogoPlayerSubmission>;
  attemptsUsedByPlayer: Record<string, number>;
  hintsUsedByPlayer: Record<string, LogoHintKind[]>;
  clearStepsByPlayer: Record<string, number>;
  wrongFeedbackByPlayer: Record<string, { message: string; at: number }>;

  scores: Record<string, number>;
  correctCount: Record<string, number>;
  claritySum: Record<string, number>;
  responseMsSum: Record<string, number>;
  lastReveal: LogoRoundOutcome | null;
}
