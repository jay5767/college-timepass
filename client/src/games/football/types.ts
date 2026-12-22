export type PowerUpKind =
  | "powerful_strike"
  | "speed_boost"
  | "magnet_foot"
  | "freeze_blast"
  | "wall_breaker";

export interface NetDef {
  id: string;
  ownerId: string;
  label: string;
  x: number;
  y: number;
  width: number;
  height: number;
  side: "left" | "right" | "top" | "bottom" | "tl" | "tr" | "bl" | "br";
}

export interface FootballPlayerView {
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
}

export interface FieldPowerUpPickup {
  id: string;
  kind: PowerUpKind;
  x: number;
  y: number;
  radius: number;
  spawnedAt: number;
}

export interface FootballView {
  phase: "PLAY" | "GOAL_PAUSE" | "GAME_OVER";
  mode: "2v2" | "ffa";
  ffaLayout: "4side" | "corner";
  ffaScoringRule: "points" | "lives";
  teamAssignment: "auto" | "manual";
  fieldWidth: number;
  fieldHeight: number;
  ballRadius: number;
  playerRadius: number;
  ball: { x: number; y: number; vx: number; vy: number; angle: number; spin: number };
  nets: NetDef[];
  players: FootballPlayerView[];
  pickups: FieldPowerUpPickup[];
  teamScores: { A: number; B: number };
  timeLeftSec: number | null;
  goalTarget: number | null;
  lastScorerName: string | null;
  lastScoringTeam: "A" | "B" | null;
  winnerLabel: string | null;
  serverTime: number;
}

export interface TimedSnapshot {
  receivedAt: number;
  view: FootballView;
}
