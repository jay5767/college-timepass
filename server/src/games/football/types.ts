import type Matter from "matter-js";

export type FootballMode = "2v2" | "ffa";
export type FfaLayout = "4side" | "corner";
export type FfaScoringRule = "points" | "lives";
export type FieldSize = "small" | "medium" | "large";
export type MatchLength = "1m" | "3m" | "5m" | "goals_3" | "goals_5";
export type BallPreset = "normal" | "light" | "heavy";
export type BotBehavior = "static" | "movable";
export type BotDifficulty = "easy" | "medium" | "hard";
export type TeamAssignment = "auto" | "manual";

export type PowerUpKind =
  | "powerful_strike"
  | "speed_boost"
  | "magnet_foot"
  | "freeze_blast"
  | "wall_breaker";

export interface FootballSettings {
  mode: FootballMode;
  ffaLayout: FfaLayout;
  ffaScoringRule: FfaScoringRule;
  fieldSize: FieldSize;
  matchLength: MatchLength;
  ballPreset: BallPreset;
  botCount: number;
  botBehavior: BotBehavior;
  botDifficulty: BotDifficulty;
  powerUpsEnabled: boolean;
  teamAssignment: TeamAssignment;
}

export interface FootballInput {
  moveX: number;
  moveY: number;
  kickPower?: number; // 0..1 when releasing kick
  triggerPower?: boolean;
}

export interface NetDef {
  id: string; // "teamA", "teamB", or slotId "s0".."s3"
  ownerId: string; // team ("A" | "B") or participantId
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  side: "left" | "right" | "top" | "bottom" | "tl" | "tr" | "bl" | "br";
}

export interface FootballParticipant {
  id: string;
  nickname: string;
  isBot: boolean;
  disconnectedAsBot: boolean;
  connected: boolean;
  team: "A" | "B" | null;
  slotIndex: number; // 0..3
  spawnX: number;
  spawnY: number;
  score: number;
  goals: number;
  lives: number;
  eliminated: boolean;
  input: { moveX: number; moveY: number };
  heldPowerUp: PowerUpKind | null;
  activePowerUp: PowerUpKind | null;
  powerUpUntil: number;
  frozenUntil: number;
  strikeCharged: boolean;
  lastKickAt: number;
}

export interface FieldPowerUpPickup {
  id: string;
  kind: PowerUpKind;
  x: number;
  y: number;
  radius: number;
  spawnedAt: number;
}

export interface FootballPhysicsWorld {
  engine: Matter.Engine;
  ball: Matter.Body;
  playerBodies: Map<string, Matter.Body>;
  nets: NetDef[];
  fieldWidth: number;
  fieldHeight: number;
  ballRadius: number;
  playerRadius: number;
}

export interface FootballState {
  settings: FootballSettings;
  hostId: string;
  phase: "PLAY" | "GOAL_PAUSE" | "GAME_OVER";
  startedAt: number;
  matchEndsAt: number | null;
  goalTarget: number | null;
  goalPauseUntil: number | null;
  lastScorerName: string | null;
  lastScoringTeam: "A" | "B" | null;
  teamScores: { A: number; B: number };
  participants: FootballParticipant[];
  pickups: FieldPowerUpPickup[];
  nextPickupAt: number;
  lastPhysicsAt: number;
  physicsAccumulatorMs: number;
  lastTouchPlayerId: string | null;
  winnerLabel: string | null;
  world: FootballPhysicsWorld;
}

export interface FootballView {
  phase: "PLAY" | "GOAL_PAUSE" | "GAME_OVER";
  mode: FootballMode;
  ffaLayout: FfaLayout;
  ffaScoringRule: FfaScoringRule;
  teamAssignment: TeamAssignment;
  fieldWidth: number;
  fieldHeight: number;
  ballRadius: number;
  playerRadius: number;
  ball: { x: number; y: number; vx: number; vy: number; angle: number; spin: number };
  nets: NetDef[];
  players: Array<{
    id: string;
    nickname: string;
    isBot: boolean;
    connected: boolean;
    team: "A" | "B" | null;
    slotIndex: number;
    x: number;
    y: number;
    vx: number;
    vy: number;
    score: number;
    goals: number;
    lives: number;
    eliminated: boolean;
    heldPowerUp: PowerUpKind | null;
    activePowerUp: PowerUpKind | null;
    frozen: boolean;
    strikeCharged: boolean;
  }>;
  pickups: FieldPowerUpPickup[];
  teamScores: { A: number; B: number };
  timeLeftSec: number | null;
  goalTarget: number | null;
  lastScorerName: string | null;
  lastScoringTeam: "A" | "B" | null;
  winnerLabel: string | null;
  serverTime: number;
}
