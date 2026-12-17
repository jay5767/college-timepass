import type { RoomPlayer } from "@ctp/shared";

export type StopwatchMode =
  | "target"
  | "guess_the_time"
  | "free_form"
  | "exact_time"
  | "ladder"
  | "bullseye"
  | "dont_go_over"
  | "knockout"
  | "relay";

export type StopwatchPlayStyle = "simultaneous" | "turn_by_turn";

export type StopwatchTolerance = "dead_on" | "tight" | "normal" | "forgiving";

export type ExactTimePreset = "1" | "3" | "5" | "10" | "surprise" | "custom";

export type StopwatchPhase =
  | "ATTEMPT"
  | "GUESS_INPUT"
  | "REVEAL"
  | "FREE_FORM";

export interface StopwatchSettings {
  mode: StopwatchMode;
  playStyle: StopwatchPlayStyle;
  rounds: number;
  targetMinSec: number;
  targetMaxSec: number;
  exactPreset: ExactTimePreset;
  customTargetSec: number;
  tolerance: StopwatchTolerance;
  exactGoalPoints: number;
  dontGoOverMinSec: number;
  dontGoOverMaxSec: number;
  relayTargetSec: number;
  relayCoop: boolean;
}

export interface StopwatchAttemptRecord {
  playerId: string;
  nickname: string;
  elapsedSec: number;
  targetSec: number;
  deltaSec: number; // elapsed - target (signed)
  absErrorSec: number;
  pointsAwarded: number;
  hitLabel?: string; // "Dead on", "Inner ring", "Outer ring", "Close enough", "Missed"
  teamId?: "A" | "B";
  timedOut?: boolean;
}

export interface FreeFormSegment {
  id: string;
  playerId: string;
  nickname: string;
  action: "start" | "stop" | "reset";
  durationSec: number;
  totalSec: number;
  timestamp: number;
}

export interface DontGoOverTurn {
  playerId: string;
  nickname: string;
  addedSec: number;
  cumulativeSec: number;
  busted: boolean;
  exactHit: boolean;
}

export interface StopwatchRoundLog {
  round: number;
  title: string;
  subtitle: string;
  attempts: StopwatchAttemptRecord[];
}

export interface StopwatchState {
  settings: StopwatchSettings;
  players: RoomPlayer[];
  phase: StopwatchPhase;
  round: number;
  totalRounds: number;
  phaseStartedAt: number;
  phaseDeadline: number | null;
  phaseTotalSec: number;

  // Target / Ladder / Bullseye / Exact / Knockout
  targetSec: number;
  roundTargetsByPlayer: Record<string, number>; // Used in Ladder where each player has their rung target
  rungs: Record<string, number>; // 0, 1, 2 (clearing 2 wins!)
  exactPot: number;
  aliveIds: string[];
  eliminationOrder: string[];

  // Turn management
  turnOrder: string[];
  currentTurnIdx: number;
  startedAtByPlayer: Record<string, number>;
  submittedByPlayer: Record<string, StopwatchAttemptRecord>;

  // Guess the time
  runnerIdx: number;
  runnerId: string | null;
  runnerElapsedSec: number | null;
  guessesByPlayer: Record<string, number>; // playerId -> guessed seconds

  // Don't go over
  dontGoOverLimitSec: number;
  dontGoOverTotalSec: number;
  dontGoOverTurns: DontGoOverTurn[];
  dontGoOverOutcomeText: string | null;

  // Free-form shared stopwatch
  freeFormRunning: boolean;
  freeFormStartedAt: number | null;
  freeFormAccumulatedMs: number;
  freeFormStartedByName: string | null;
  freeFormHidden: boolean;
  freeFormSegments: FreeFormSegment[];

  // Relay teams
  relayTeams: Record<string, "A" | "B">; // playerId -> team
  relayOrder: string[];

  // Cumulative scores & stats
  scores: Record<string, number>;
  lastReveal: {
    title: string;
    subtitle: string;
    attempts: StopwatchAttemptRecord[];
    winnerIds: string[];
    bestShotId: string | null;
  } | null;
  roundHistory: StopwatchRoundLog[];

  totalAbsErrorSec: Record<string, number>;
  attemptCount: Record<string, number>;
  deadOnCount: Record<string, number>;
  closestAttempt: { playerId: string; nickname: string; absErrorSec: number; targetSec: number } | null;
}
