import type { RoomPlayer } from "@ctp/shared";

export type GeoMode = "country_clues" | "capital" | "landmark" | "pin";
export type GeoModeSetting = "mixed" | GeoMode;
export type GeoDifficulty = "easy" | "medium" | "hard";
export type GeoHintKind = "continent" | "climate" | "population" | "neighbors";

export interface CountryClueRecord {
  country: string;
  isoNumeric: string;
  lat: number;
  lng: number;
  continent: string;
  climate: string;
  populationRange: string;
  neighborCount: string;
  difficulty: 1 | 2 | 3;
  aliases: string[];
  clues: [string, string, string, string, string];
}

export interface CapitalRecord {
  country: string;
  capital: string;
  continent: string;
  isoNumeric: string;
  lat: number;
  lng: number;
  difficulty: 1 | 2 | 3;
  aliases: string[];
  climate: string;
  populationRange: string;
  neighborCount: string;
}

export interface LandmarkRecord {
  id: string;
  name: string;
  aliases: string[];
  country: string;
  coordinates: { lat: number; lng: number };
  continent: string;
  climate: string;
  populationRange: string;
  neighborCount: string;
  difficulty: 1 | 2 | 3;
  imageFile: string;
  attribution: string;
}

export interface LocationPinRecord {
  id: string;
  name: string;
  country: string;
  kind: string;
  lat: number;
  lng: number;
  difficulty: 1 | 2 | 3;
  continent: string;
  climate: string;
  populationRange: string;
  neighborCount: string;
}

export interface GeoSettings {
  mode: GeoModeSetting;
  rounds: number;
  timePerRound: number;
  difficulty: GeoDifficulty;
  allowHints: boolean;
}

export interface PreparedGeoRound {
  mode: GeoMode;
  targetName: string;
  targetCountry: string;
  continent: string;
  climate: string;
  populationRange: string;
  neighborCount: string;
  lat: number;
  lng: number;
  isoNumeric: string | null;

  // Mode-specific fields
  clues: [string, string, string, string, string] | null;
  options: [string, string, string, string] | null;
  correctOptionIndex: number | null;
  imageFile: string | null;
  attribution: string | null;
  pinPrompt: string | null;
  pinIsCoordinates: boolean;
}

export interface GeoPlayerSubmission {
  playerId: string;
  points: number;
  correct: boolean;
  elapsedMs: number;
  chosenOptionIndex: number | null;
  typedAnswer: string | null;
  bonusCountry: string | null;
  bonusCountryCorrect: boolean;
  pinCoords: { lat: number; lng: number } | null;
  distanceKm: number | null;
}

export interface GeoRoundReveal {
  mode: GeoMode;
  answerLabel: string;
  country: string;
  continent: string;
  lat: number;
  lng: number;
  isoNumeric: string | null;
  correctOptionIndex: number | null;
  imageFile: string | null;
  attribution: string | null;
  pointsGained: Record<string, number>;
  pinsByPlayer: Record<
    string,
    { lat: number; lng: number; distanceKm: number; points: number; nickname: string }
  >;
  correctPlayerIds: string[];
}

export interface GeoGameState {
  players: RoomPlayer[];
  settings: GeoSettings;
  deck: PreparedGeoRound[];
  allCountryNames: string[];
  roundIdx: number;
  phase: "INTRO" | "PLAY" | "REVEAL";
  phaseStartedAt: number;
  phaseDeadline: number | null;
  phaseTotalSec: number;
  autoClueCount: number;

  manualClueIndexByPlayer: Record<string, number>;
  hintsUsedByPlayer: Record<string, GeoHintKind[]>;
  submissions: Record<string, GeoPlayerSubmission>;

  scores: Record<string, number>;
  correctCount: Record<string, number>;
  pinDistancesByPlayer: Record<string, number[]>;
  lastReveal: GeoRoundReveal | null;
}
