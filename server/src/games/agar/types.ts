export type AgarMode = "timed" | "survival";
export type AgarSkin = "solid" | "ring" | "target" | "stripes" | "spiral" | "grid";

export interface AgarSettings {
  mode: AgarMode;
  durationSec: number;
  arenaSize: number;
  maxCells: number;
  eatRatio: number;
  virusesEnabled: boolean;
  botCount: number;
  speedConstant: number;
}

export interface AgarCell {
  id: string;
  ownerId: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  mass: number;
  radius: number;
  mergeAt: number;
}

export interface AgarFoodPellet {
  id: string;
  x: number;
  y: number;
  radius: number;
  mass: number;
  color: string;
}

export interface AgarEjectedMass {
  id: string;
  ownerId: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  mass: number;
  color: string;
  graceUntil: number;
}

export interface AgarVirus {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  mass: number;
  feeds: number;
}

export interface AgarPlayerState {
  playerId: string;
  nickname: string;
  isBot: boolean;
  color: string;
  skin: AgarSkin;
  alive: boolean;
  eliminated: boolean;
  respawnAt: number | null;
  targetX: number;
  targetY: number;
  cells: AgarCell[];
  peakMass: number;
  kills: number;
  pelletsEaten: number;
  connected: boolean;
  lastBotDecisionAt?: number;
}

export interface AgarLeaderboardRow {
  playerId: string;
  nickname: string;
  mass: number;
  peakMass: number;
  kills: number;
  alive: boolean;
  isBot: boolean;
  color: string;
  rank: number;
}

export interface AgarGameState {
  settings: AgarSettings;
  hostId: string;
  startedAt: number;
  endsAt: number;
  lastTickAt: number;
  nextEntityId: number;
  players: Record<string, AgarPlayerState>;
  playerOrder: string[];
  foods: AgarFoodPellet[];
  ejects: AgarEjectedMass[];
  viruses: AgarVirus[];
  recentEvents: Array<{ id: string; text: string; at: number }>;
}
