import type { RoomPlayer } from "@ctp/shared";

export type FlagContinent =
  | "Asia"
  | "Europe"
  | "Africa"
  | "North America"
  | "South America"
  | "Oceania";

export type FlagTier = "easy" | "medium" | "hard";
export type FlagLevelSetting = "easy" | "medium" | "hard" | "expert" | "ramp";
export type RoundFlagTier = "easy" | "medium" | "hard" | "expert";

export interface CountryRecord {
  code: string;
  name: string;
  aliases: string[];
  continent: FlagContinent;
  tier: FlagTier;
  lookalikeGroup?: string;
}

export interface CountryLoaded extends CountryRecord {
  flagSvg: string;
}

export interface FlagSettings {
  level: FlagLevelSetting;
  flagCount: number;
  useTierDefaultTimers: boolean;
  timePerFlag: number;
}

export interface PreparedFlagRound {
  country: CountryLoaded;
  roundTier: RoundFlagTier;
  answerMode: "multiple_choice" | "typed";
  timeSec: number;
  options: [string, string, string, string] | null;
  correctOptionIndex: number | null;
}

export interface FlagSubmission {
  playerId: string;
  correct: boolean;
  chosenOptionIndex: number | null;
  typedText: string | null;
  elapsedMs: number;
  points: number;
  multiplier: number;
  streakAfter: number;
}

export interface FlagRevealData {
  code: string;
  name: string;
  aliases: string[];
  continent: FlagContinent;
  roundTier: RoundFlagTier;
  lookalikeGroup: string | null;
  flagSvg: string;
  correctOptionIndex: number | null;
  pointsGained: Record<string, number>;
  multipliers: Record<string, number>;
  streaksAfter: Record<string, number>;
  chosenOptionByPlayer: Record<string, number | null>;
}

export interface FlagGameState {
  players: RoomPlayer[];
  settings: FlagSettings;
  deck: PreparedFlagRound[];
  roundIdx: number;
  phase: "INTRO" | "GUESS" | "REVEAL";
  phaseStartedAt: number;
  phaseDeadline: number | null;
  phaseTotalSec: number;

  submissions: Record<string, FlagSubmission>;
  scores: Record<string, number>;
  streaks: Record<string, number>;
  bestStreaks: Record<string, number>;
  correctCount: Record<string, number>;
  correctMsSum: Record<string, number>;
  lastReveal: FlagRevealData | null;
}
