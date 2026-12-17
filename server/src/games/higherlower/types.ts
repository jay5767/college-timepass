export type HigherLowerMode = "survival" | "score_attack" | "solo_endless";
export type HigherLowerDifficulty = "normal" | "hard";
export type GuessChoice = "higher" | "lower";

export interface HLItem {
  id: string;
  name: string;
  value: number;
  unit: string;
  year: string;
  source: string;
  description?: string;
  imageUrl?: string;
}

export interface HLDataset {
  id: string;
  name: string;
  unit: string;
  items: HLItem[];
}

export interface HLSettings {
  mode: HigherLowerMode;
  sets: string[];
  timerSec: number;
  questionCount: number;
  difficulty: HigherLowerDifficulty;
}

export interface HLPlayerState {
  playerId: string;
  nickname: string;
  score: number;
  streak: number;
  longestStreak: number;
  correctCount: number;
  eliminated: boolean;
  eliminatedAtStep: number | null;
  totalResponseMs: number;
  connected: boolean;
}

export interface HLGuessRecord {
  choice: GuessChoice;
  locked: boolean;
  submittedAt: number;
}

export interface HLRevealInfo {
  actualValueB: number;
  correctChoice: GuessChoice;
  playerOutcomes: Record<
    string,
    {
      choice: GuessChoice | null;
      correct: boolean;
      pointsGained: number;
      streakAfter: number;
      eliminated: boolean;
    }
  >;
}

export type HLPhase = "GUESS" | "REVEAL";

export interface HLGameState {
  settings: HLSettings;
  hostId: string;
  effectiveMode: HigherLowerMode;
  phase: HLPhase;
  stepNumber: number;
  phaseStartedAt: number;
  phaseEndsAt: number;
  activeSetId: string;
  activeSetName: string;
  usedItemIds: string[];
  itemA: HLItem;
  itemB: HLItem;
  guesses: Record<string, HLGuessRecord>;
  reveal: HLRevealInfo | null;
  willEndGame: boolean;
  players: Record<string, HLPlayerState>;
  playerOrder: string[];
  seed: number;
}
