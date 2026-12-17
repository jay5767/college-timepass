export type SpotMode = "coop" | "race";
export type SpotDifficulty = "easy" | "medium" | "hard";
export type SpotPictureStyle = "curated" | "photos" | "illustrated";
export type MutationKind =
  | "remove"
  | "add"
  | "move"
  | "resize"
  | "recolor"
  | "flip"
  | "replace"
  | "curated_edit"
  | "photo_recolor"
  | "photo_bw"
  | "photo_flip"
  | "photo_zoom"
  | "photo_erase"
  | "photo_bright";

export type ShapeDef =
  | {
      kind: "circle";
      cx: number;
      cy: number;
      r: number;
      role: "primary" | "secondary" | "accent" | "detail";
      strokeOnly?: boolean;
      strokeWidth?: number;
    }
  | {
      kind: "ellipse";
      cx: number;
      cy: number;
      rx: number;
      ry: number;
      role: "primary" | "secondary" | "accent" | "detail";
      strokeOnly?: boolean;
      strokeWidth?: number;
    }
  | {
      kind: "rect";
      x: number;
      y: number;
      w: number;
      h: number;
      rx?: number;
      role: "primary" | "secondary" | "accent" | "detail";
      strokeOnly?: boolean;
      strokeWidth?: number;
    }
  | {
      kind: "polygon";
      points: string;
      role: "primary" | "secondary" | "accent" | "detail";
      strokeOnly?: boolean;
      strokeWidth?: number;
    }
  | {
      kind: "path";
      d: string;
      role: "primary" | "secondary" | "accent" | "detail";
      strokeOnly?: boolean;
      strokeWidth?: number;
    }
  | {
      kind: "line";
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      role: "primary" | "secondary" | "accent" | "detail";
      strokeWidth: number;
    };

export type ZoneTag = "sky" | "horizon" | "ground" | "indoor" | "underwater" | "space";

export interface SpotObjectTemplate {
  id: string;
  name: string;
  similarGroup: string;
  zones: ZoneTag[];
  defaultScale: number;
  radius: number;
  canFlip: boolean;
  shapes: ShapeDef[];
}

export interface SpotSceneTemplate {
  id: string;
  name: string;
  skyColor: string;
  groundColor: string;
  horizonY: number;
  palette: string[];
  zonesAllowed: ZoneTag[];
  backdropPath?: string;
  backdropColor?: string;
  floorLines?: boolean;
}

export interface SpotTemplatesData {
  objects: SpotObjectTemplate[];
  scenes: SpotSceneTemplate[];
}

export interface HitCircle {
  cx: number;
  cy: number;
  radius: number;
}

export interface SpotDifferenceSecret {
  id: string;
  label: string;
  kind: MutationKind;
  description: string;
  hitboxes: HitCircle[];
  /** Primary display center normalized [0..1] */
  normX: number;
  normY: number;
  normRadius: number;
}

export interface GeneratedPuzzle {
  sceneId: string;
  sceneName: string;
  attribution?: string;
  imageUrlA?: string;
  imageUrlB?: string;
  width: number;
  height: number;
  svgA: string;
  svgB: string;
  differences: SpotDifferenceSecret[];
}

export interface SpotSettings {
  mode: SpotMode;
  difficulty: SpotDifficulty;
  pictureStyle: SpotPictureStyle;
  rounds: number;
  timePerRound: number;
  hintCount: number;
}

export interface FoundDiffPublic {
  id: string;
  label: string;
  kind: MutationKind;
  description: string;
  normX: number;
  normY: number;
  normRadius: number;
  foundById: string;
  foundByName: string;
  firstClaimed: boolean;
  foundAt: number;
  hitboxes: Array<{ normX: number; normY: number; normRadius: number }>;
}

export interface SpotHintPublic {
  id: string;
  normX: number;
  normY: number;
  normRadius: number;
}

export interface SpotFeedItem {
  id: string;
  playerId: string;
  playerName: string;
  message: string;
  kind: "found" | "miss" | "hint" | "claimed";
  timestamp: number;
}

export interface SpotPlayerState {
  playerId: string;
  nickname: string;
  score: number;
  foundIds: string[];
  firstFinds: number;
  wrongClicks: number;
  hintsUsed: number;
  lockoutUntil: number;
  connected: boolean;
}

export type SpotPhase = "PLAY" | "ROUND_REVEAL";

export interface SpotGameState {
  settings: SpotSettings;
  hostId: string;
  roundNumber: number;
  totalRounds: number;
  phase: SpotPhase;
  phaseStartedAt: number;
  phaseEndsAt: number;
  usedSceneIds: string[];
  puzzle: GeneratedPuzzle;
  coopFound: Record<string, FoundDiffPublic>;
  raceClaimedBy: Record<string, { playerId: string; nickname: string; at: number }>;
  playerFoundMap: Record<string, Record<string, FoundDiffPublic>>;
  hintsUsedTeam: number;
  coopHints: SpotHintPublic[];
  playerHints: Record<string, SpotHintPublic[]>;
  penaltySeconds: number;
  feed: SpotFeedItem[];
  players: Record<string, SpotPlayerState>;
  playerOrder: string[];
  seedCounter: number;
}
