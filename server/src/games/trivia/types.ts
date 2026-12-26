import type { RoomPlayer } from "@ctp/shared";

export type TriviaDifficulty = 1 | 2 | 3;

export interface TriviaVisual {
  kind: string;
  key: string;
}

export interface TriviaQuestionRecord {
  id: string;
  topicSlug?: string;
  category: string;
  difficulty: TriviaDifficulty;
  question: string;
  options: [string, string, string, string];
  answerIndex: number;
  explanation: string;
  region: "world" | "india";
  visual?: TriviaVisual;
}

export interface TriviaQuestionFile {
  category: string;
  region: "world" | "india";
  questions: TriviaQuestionRecord[];
}

export interface TriviaSettings {
  categories: string[];
  placementTopics?: string[];
  questionCount: number;
  timePerQuestion: number;
  difficultyRamp: boolean;
  lifeline5050: boolean;
  allowHints: boolean;
  allowDoubleOrNothing: boolean;
  allowSkip: boolean;
}

export type TriviaPhase = "INTRO" | "QUESTION" | "REVEAL";

export interface PreparedQuestion {
  id: string;
  category: string;
  difficulty: TriviaDifficulty;
  region: "world" | "india";
  question: string;
  options: [string, string, string, string];
  answerIndex: number;
  explanation: string;
  visual?: TriviaVisual;
}

export interface LockedChoice {
  optionIndex: number | null; // null = passed
  responseMs: number;
  lockedAt: number;
}

export interface TriviaRevealSnapshot {
  correctIndex: number;
  explanation: string;
  distribution: [number, number, number, number];
  pointsGained: Record<string, number>;
  chosenByPlayer: Record<string, number | null>;
  responseMsByPlayer: Record<string, number | null>;
  rankDelta: Record<string, number>;
  doubledPlayers: string[];
  skippedByHost?: boolean;
}

export interface TriviaState {
  settings: TriviaSettings;
  players: RoomPlayer[];
  deck: PreparedQuestion[];
  questionIdx: number;
  phase: TriviaPhase;
  phaseStartedAt: number;
  phaseDeadline: number | null;
  phaseTotalSec: number;

  pendingChoiceByPlayer: Record<string, number>;
  lockedChoiceByPlayer: Record<string, LockedChoice>;
  used5050ByPlayer: Record<string, boolean>;
  eliminated5050ByPlayer: Record<string, number[]>;
  hintsUsedCountByPlayer: Record<string, number>;
  revealedHintByPlayer: Record<string, string>;
  usedDoubleByPlayer: Record<string, boolean>;
  activeDoubleByPlayer: Record<string, boolean>;

  scores: Record<string, number>;
  streaks: Record<string, number>;
  correctCount: Record<string, number>;
  totalResponseMs: Record<string, number>;
  correctResponseMs: Record<string, number>;
  prevRanks: Record<string, number>;
  worstMidRank: Record<string, number>;
  lastReveal: TriviaRevealSnapshot | null;
}
