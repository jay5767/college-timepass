import { z } from "zod";
import type {
  GameMeta,
  GameRankingEntry,
  GameResultSummary,
  RoomPlayer,
} from "@ctp/shared";
import type { ServerGameModule } from "../../core/GameRegistry.js";

export type Difficulty = "easy" | "medium" | "hard";
export type CoinColor = "white" | "black";
export type PieceType = "white" | "black" | "queen" | "striker";
export type SeatSide = "bottom" | "left" | "top" | "right";
export type CarromGameMode =
  | "classic_1v1"
  | "point_1v1"
  | "team_2v2"
  | "ffa_4p"
  | "freestyle";
export type CarromPlayerFormat = "1v1" | "2v2";

export interface CarromSettings {
  gameMode?: CarromGameMode;
  playerFormat?: CarromPlayerFormat;
  difficulty: Difficulty;
  humanColor: CoinColor;
}

export interface CarromPiece {
  id: number;
  type: PieceType;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  mass: number;
  alive: boolean;
}

export interface CarromSeat {
  playerId: string;
  nickname: string;
  isBot: boolean;
  connected: boolean;
  side: SeatSide;
  coinColor: CoinColor | "any";
  teamId: "A" | "B" | null;
  score: number;
  hasQueen: boolean;
}

export interface CarromState {
  settings: CarromSettings;
  seats: CarromSeat[];
  activeSeatIdx: number;
  turnSeq: number;
  phase: "AIM" | "SIMULATING" | "AI_THINK" | "AI_SLIDE" | "GAMEOVER";
  pot: number;
  pieces: CarromPiece[];
  shotPocketedOwn: number;
  shotPocketedOpp: number;
  shotPocketedAny: number;
  shotPocketedBlack: number;
  shotPocketedWhite: number;
  shotPocketedQueen: boolean;
  shotStrikerFoul: boolean;
  pendingQueenSeatIdx: number | null;
  bannerText: string;
  bannerUntil: number;
  lastTickAt: number;
  acc: number;
  aiReadyAt: number;
  aiTargetPos: number;
  aiShot: { angle: number; power: number };
  lastShot: { seq: number; strikerX: number; strikerY: number; dirX: number; dirY: number; power: number } | null;
  lastSoundEvent: { kind: "launch" | "click" | "wall" | "pocket" | "foul"; at: number } | null;
}

const LOGICAL_SIZE = 1000;
const COIN_RADIUS = 22;
const STRIKER_RADIUS = 28;
const POCKET_RADIUS = 43;
const BASELINE_MIN = 175;
const BASELINE_MAX = 825;
const BASELINE_OFFSET = 158;
const MAX_LAUNCH_SPEED = 2650;
const LINEAR_FRICTION_COIN = 1.18;
const LINEAR_FRICTION_STRIKER = 0.92;
const STOP_SPEED = 10;
const FIXED_DT = 1 / 120;
const POCKETS = [
  { x: 56, y: 56 },
  { x: 944, y: 56 },
  { x: 56, y: 944 },
  { x: 944, y: 944 },
];

const SEAT_SIDES_BY_COUNT: Record<number, SeatSide[]> = {
  2: ["bottom", "top"],
  3: ["bottom", "left", "top"],
  4: ["bottom", "left", "top", "right"],
};

export const carromSettingsSchema = z.object({
  gameMode: z.enum(["classic_1v1", "point_1v1", "team_2v2", "ffa_4p", "freestyle"]).default("classic_1v1"),
  playerFormat: z.enum(["1v1", "2v2"]).default("1v1"),
  difficulty: z.enum(["easy", "medium", "hard"]),
  humanColor: z.enum(["white", "black"]),
});

const DEFAULT_CARROM_SETTINGS: CarromSettings = {
  gameMode: "classic_1v1",
  playerFormat: "1v1",
  difficulty: "medium",
  humanColor: "white",
};

export const CARROM_META: GameMeta = {
  id: "carrom",
  name: "Carrom",
  description: "Realistic 1–4 player online Carrom with 5 modes: Classic 1v1, Point-Based 1v1, Team 2v2, Free-For-All & Freestyle.",
  minPlayers: 1,
  maxPlayers: 4,
  soloAllowed: true,
  implemented: true,
  howToPlay: {
    summary:
      "Slide the striker along your baseline, pull back like a slingshot to aim and set power, and pocket coins across 5 tournament & party modes!",
    steps: [
      "Choose from 5 modes: Classic 1v1, Point-Based 1v1 (10/20/50 pts), Team 2v2 (opposite partners), Free-For-All (4-player points), or Freestyle (any coin colour).",
      "On your turn, slide the striker along your baseline (never overlapping coins) and pull back to aim and set shot power.",
      "Valid pockets grant an extra turn. Pocket the Red Queen and cover it with a valid coin on the same or next shot!",
    ],
  },
  defaultSettings: { ...DEFAULT_CARROM_SETTINGS },
  settingsSchema: [
    {
      key: "gameMode",
      label: "Game Mode",
      type: "select",
      options: [
        {
          value: "classic_1v1",
          label: "Classic 1v1",
          description: "Assigned Black vs White coins with standard Queen-covering (+3) & foul penalties.",
        },
        {
          value: "point_1v1",
          label: "Point-Based 1v1",
          description: "2 players collect any coin for points: Black = 10, White = 20, Queen = 50. Highest score wins.",
        },
        {
          value: "team_2v2",
          label: "Team 2v2",
          description: "4 players in 2 teams sitting opposite each other, sharing team score & rotating turns.",
        },
        {
          value: "ffa_4p",
          label: "Free-For-All (1v1v1v1)",
          description: "4 individual players compete for points (Black 10, White 20, Queen 50). Highest score wins.",
        },
        {
          value: "freestyle",
          label: "Freestyle",
          description: "No assigned coin colour! Pocket any coin (Black 10, White 20, Queen 50) in 1v1 or 2v2.",
        },
      ],
    },
    {
      key: "playerFormat",
      label: "Freestyle Format",
      type: "select",
      options: [
        { value: "1v1", label: "1v1 Singles", description: "Two individual players compete head-to-head." },
        { value: "2v2", label: "2v2 Teams", description: "Four players in two opposite-seat teams sharing points." },
      ],
    },
    {
      key: "difficulty",
      label: "Bot Difficulty",
      type: "select",
      options: [
        { value: "easy", label: "Easy" },
        { value: "medium", label: "Medium" },
        { value: "hard", label: "Hard" },
      ],
    },
    {
      key: "humanColor",
      label: "P1 / Team A Coins",
      type: "select",
      options: [
        { value: "white", label: "White" },
        { value: "black", label: "Black" },
      ],
    },
  ],
};

function setupPieces(): CarromPiece[] {
  const pieces: CarromPiece[] = [];
  let id = 1;
  pieces.push({ id: id++, type: "queen", x: 500, y: 500, vx: 0, vy: 0, r: COIN_RADIUS, mass: 1, alive: true });
  const r1 = 46;
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3 - Math.PI / 2;
    pieces.push({
      id: id++,
      type: i % 2 === 0 ? "white" : "black",
      x: 500 + Math.cos(a) * r1,
      y: 500 + Math.sin(a) * r1,
      vx: 0,
      vy: 0,
      r: COIN_RADIUS,
      mass: 1,
      alive: true,
    });
  }
  const r2 = 91;
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6 - Math.PI / 2;
    const rad = i % 2 === 0 ? r2 : 80;
    pieces.push({
      id: id++,
      type: i % 2 === 0 ? "black" : "white",
      x: 500 + Math.cos(a) * rad,
      y: 500 + Math.sin(a) * rad,
      vx: 0,
      vy: 0,
      r: COIN_RADIUS,
      mass: 1,
      alive: true,
    });
  }
  pieces.push({
    id: 99,
    type: "striker",
    x: 500,
    y: 1000 - BASELINE_OFFSET,
    vx: 0,
    vy: 0,
    r: STRIKER_RADIUS,
    mass: 2.2,
    alive: true,
  });
  return pieces;
}

function getStriker(state: CarromState): CarromPiece | undefined {
  return state.pieces.find((p) => p.type === "striker");
}

function findNearestFreeSpot(state: CarromState, tx: number, ty: number, radius: number) {
  const isFree = (x: number, y: number) => {
    if (x < radius + 10 || x > 1000 - radius - 10 || y < radius + 10 || y > 1000 - radius - 10)
      return false;
    for (const p of state.pieces) {
      if (!p.alive || p.type === "striker") continue;
      if (Math.hypot(p.x - x, p.y - y) < p.r + radius + 2) return false;
    }
    return true;
  };
  if (isFree(tx, ty)) return { x: tx, y: ty };
  for (let rad = 12; rad <= 300; rad += 12) {
    for (let a = 0; a < Math.PI * 2; a += Math.PI / 8) {
      const nx = tx + Math.cos(a) * rad;
      const ny = ty + Math.sin(a) * rad;
      if (isFree(nx, ny)) return { x: nx, y: ny };
    }
  }
  return { x: 500, y: 500 };
}

function resetStrikerForTurn(state: CarromState) {
  state.turnSeq += 1;
  state.lastShot = null;
  const side = state.seats[state.activeSeatIdx]?.side ?? "bottom";
  const anchor =
    side === "bottom"
      ? { x: 500, y: 1000 - BASELINE_OFFSET }
      : side === "top"
        ? { x: 500, y: BASELINE_OFFSET }
        : side === "left"
          ? { x: BASELINE_OFFSET, y: 500 }
          : { x: 1000 - BASELINE_OFFSET, y: 500 };

  const pos = findNearestFreeSpot(state, anchor.x, anchor.y, STRIKER_RADIUS);
  const sx = side === "bottom" || side === "top" ? Math.max(BASELINE_MIN, Math.min(BASELINE_MAX, pos.x)) : anchor.x;
  const sy = side === "left" || side === "right" ? Math.max(BASELINE_MIN, Math.min(BASELINE_MAX, pos.y)) : anchor.y;

  let striker = getStriker(state);
  if (!striker) {
    striker = { id: 99, type: "striker", x: sx, y: sy, vx: 0, vy: 0, r: STRIKER_RADIUS, mass: 2.2, alive: true };
    state.pieces.push(striker);
  } else {
    striker.x = sx;
    striker.y = sy;
    striker.vx = 0;
    striker.vy = 0;
    striker.alive = true;
  }
}

function stepPhysicsSubstep(state: CarromState, dt: number, now: number) {
  const alive = state.pieces.filter((p) => p.alive);
  for (const p of alive) {
    if (p.vx === 0 && p.vy === 0) continue;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    const lin = p.type === "striker" ? LINEAR_FRICTION_STRIKER : LINEAR_FRICTION_COIN;
    const damp = Math.max(0, 1 - lin * dt);
    p.vx *= damp;
    p.vy *= damp;
    let spd = Math.hypot(p.vx, p.vy);
    if (spd > 0 && spd < 55) {
      const nextSpd = Math.max(0, spd - 160 * dt);
      const scale = nextSpd / spd;
      p.vx *= scale;
      p.vy *= scale;
      spd = nextSpd;
    }
    if (spd < STOP_SPEED) {
      p.vx = 0;
      p.vy = 0;
    }
  }

  for (const p of alive) {
    if (p.vx === 0 && p.vy === 0) continue;
    let hitWall = false;
    const spd = Math.hypot(p.vx, p.vy);
    if (p.x - p.r < 0) { p.x = p.r; p.vx = Math.abs(p.vx) * 0.85; p.vy *= 0.97; hitWall = true; }
    else if (p.x + p.r > LOGICAL_SIZE) { p.x = LOGICAL_SIZE - p.r; p.vx = -Math.abs(p.vx) * 0.85; p.vy *= 0.97; hitWall = true; }
    if (p.y - p.r < 0) { p.y = p.r; p.vy = Math.abs(p.vy) * 0.85; p.vx *= 0.97; hitWall = true; }
    else if (p.y + p.r > LOGICAL_SIZE) { p.y = LOGICAL_SIZE - p.r; p.vy = -Math.abs(p.vy) * 0.85; p.vx *= 0.97; hitWall = true; }
    if (hitWall && spd > 220) {
      state.lastSoundEvent = { kind: "wall", at: now };
    }
  }

  for (let i = 0; i < alive.length; i++) {
    for (let j = i + 1; j < alive.length; j++) {
      const p1 = alive[i]!;
      const p2 = alive[j]!;
      if (p1.vx === 0 && p1.vy === 0 && p2.vx === 0 && p2.vy === 0) continue;
      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const dist = Math.hypot(dx, dy);
      const minDist = p1.r + p2.r;
      if (dist < minDist && dist > 0.0001) {
        const nx = dx / dist;
        const ny = dy / dist;
        const overlap = minDist - dist;
        const inv1 = 1 / p1.mass;
        const inv2 = 1 / p2.mass;
        const invSum = inv1 + inv2;
        p1.x -= nx * overlap * (inv1 / invSum);
        p1.y -= ny * overlap * (inv1 / invSum);
        p2.x += nx * overlap * (inv2 / invSum);
        p2.y += ny * overlap * (inv2 / invSum);
        const vn = (p2.vx - p1.vx) * nx + (p2.vy - p1.vy) * ny;
        if (vn < 0) {
          const jImp = (-(1 + 0.86) * vn) / invSum;
          p1.vx -= jImp * inv1 * nx;
          p1.vy -= jImp * inv1 * ny;
          p2.vx += jImp * inv2 * nx;
          p2.vy += jImp * inv2 * ny;
          if (Math.abs(jImp) > 85) {
            state.lastSoundEvent = { kind: "click", at: now };
          }
        }
      }
    }
  }

  const activeColor = state.seats[state.activeSeatIdx]?.coinColor ?? "white";
  for (const p of alive) {
    for (const pkt of POCKETS) {
      if (Math.hypot(p.x - pkt.x, p.y - pkt.y) <= POCKET_RADIUS) {
        p.alive = false;
        p.vx = 0;
        p.vy = 0;
        state.lastSoundEvent = { kind: "pocket", at: now };
        if (p.type === "striker") state.shotStrikerFoul = true;
        else if (p.type === "queen") state.shotPocketedQueen = true;
        else {
          state.shotPocketedAny += 1;
          if (p.type === "black") state.shotPocketedBlack += 1;
          else if (p.type === "white") state.shotPocketedWhite += 1;
          if (activeColor === "any" || p.type === activeColor) state.shotPocketedOwn += 1;
          else state.shotPocketedOpp += 1;
        }
        break;
      }
    }
  }
}

function isPointScoringMode(mode: CarromGameMode = "classic_1v1"): boolean {
  return mode === "point_1v1" || mode === "ffa_4p" || mode === "freestyle";
}

function isTeamMode(state: CarromState): boolean {
  return (
    state.settings.gameMode === "team_2v2" ||
    (state.settings.gameMode === "freestyle" && state.settings.playerFormat === "2v2")
  );
}

function getTeamScore(state: CarromState, teamId: "A" | "B"): number {
  const bonus = isPointScoringMode(state.settings.gameMode) ? 50 : 3;
  return state.seats
    .filter((s) => s.teamId === teamId)
    .reduce((sum, s) => sum + s.score + (s.hasQueen ? bonus : 0), 0);
}

function buildResults(state: CarromState): GameResultSummary {
  const pointMode = isPointScoringMode(state.settings.gameMode);
  const teamMode = isTeamMode(state);
  const queenBonus = pointMode ? 50 : 3;

  const totals = state.seats.map((s) => {
    if (teamMode && s.teamId) return getTeamScore(state, s.teamId);
    return s.score + (s.hasQueen ? queenBonus : 0);
  });
  const maxScore = Math.max(...totals);
  const rankings: GameRankingEntry[] = [...state.seats]
    .map((s, idx) => ({ seat: s, total: totals[idx]! }))
    .sort((a, b) => b.total - a.total)
    .map((entry, rankIdx) => ({
      playerId: entry.seat.playerId,
      nickname: entry.seat.nickname,
      score: entry.total,
      rank: rankIdx + 1,
      isWinner: entry.total === maxScore,
      stats: teamMode
        ? `Team ${entry.seat.teamId}: ${entry.total} ${pointMode ? "pts" : "coins"}${entry.seat.hasQueen ? " (Queen)" : ""}`
        : `${entry.seat.score} ${pointMode ? "pts" : "coins"}${entry.seat.hasQueen ? " + Queen" : ""}`,
    }));
  const winners = rankings.filter((r) => r.isWinner).map((r) => r.nickname);
  const summaryNote = teamMode
    ? getTeamScore(state, "A") === getTeamScore(state, "B")
      ? "Team A & Team B Tie!"
      : getTeamScore(state, "A") > getTeamScore(state, "B")
        ? "Team A Wins!"
        : "Team B Wins!"
    : winners.length > 1
      ? `Tie: ${winners.join(" & ")}`
      : `${winners[0]} wins!`;

  return {
    gameId: "carrom",
    rankings,
    awards: [],
    summaryNote,
  };
}

function evaluateShotAndAdvanceTurn(state: CarromState, now: number): GameResultSummary | undefined {
  const idx = state.activeSeatIdx;
  const seat = state.seats[idx]!;
  const mode = state.settings.gameMode;
  const pointMode = isPointScoringMode(mode);
  const teamMode = isTeamMode(state);
  const assignedColorMode = mode === "classic_1v1" || mode === "team_2v2";

  if (pointMode) {
    const pts = state.shotPocketedBlack * 10 + state.shotPocketedWhite * 20;
    seat.score += pts;
  } else {
    seat.score += state.shotPocketedOwn;
    if (state.shotPocketedOpp > 0) {
      const oppSeat = state.seats.find((s) => s.coinColor !== seat.coinColor);
      if (oppSeat) oppSeat.score += state.shotPocketedOpp;
    }
  }

  const hasFoul =
    state.shotStrikerFoul || (assignedColorMode && state.shotPocketedOpp > 0 && state.shotPocketedOwn === 0);
  const validOwn = pointMode ? state.shotPocketedAny > 0 : state.shotPocketedOwn > 0;

  // Handle pending Queen from previous shot of this player
  if (state.pendingQueenSeatIdx === idx) {
    if (validOwn && !state.shotStrikerFoul) {
      seat.hasQueen = true;
      state.pendingQueenSeatIdx = null;
      state.bannerText = "QUEEN COVERED!";
      state.bannerUntil = now + 1300;
    } else {
      state.pendingQueenSeatIdx = null;
      const spot = findNearestFreeSpot(state, 500, 500, COIN_RADIUS);
      state.pieces.push({ id: now + Math.random(), type: "queen", x: spot.x, y: spot.y, vx: 0, vy: 0, r: COIN_RADIUS, mass: 1, alive: true });
      state.bannerText = "QUEEN RETURNED";
      state.bannerUntil = now + 1200;
    }
  }

  // Handle Queen pocketed on this shot
  if (state.shotPocketedQueen) {
    if (state.shotStrikerFoul) {
      const spot = findNearestFreeSpot(state, 500, 500, COIN_RADIUS);
      state.pieces.push({ id: now + Math.random(), type: "queen", x: spot.x, y: spot.y, vx: 0, vy: 0, r: COIN_RADIUS, mass: 1, alive: true });
    } else if (validOwn) {
      seat.hasQueen = true;
      state.bannerText = "QUEEN COVERED!";
      state.bannerUntil = now + 1300;
    } else {
      state.pendingQueenSeatIdx = idx;
      state.bannerText = "COVER THE QUEEN!";
      state.bannerUntil = now + 1400;
    }
  }

  if (hasFoul) {
    state.lastSoundEvent = { kind: "foul", at: now };
    state.bannerText = "FOUL";
    state.bannerUntil = now + 1200;
    if (pointMode) {
      seat.score = Math.max(0, seat.score - 10);
    } else if (seat.score > 0 && seat.coinColor !== "any") {
      seat.score -= 1;
      const spot = findNearestFreeSpot(state, 500, 500, COIN_RADIUS);
      state.pieces.push({ id: now + Math.random(), type: seat.coinColor, x: spot.x, y: spot.y, vx: 0, vy: 0, r: COIN_RADIUS, mass: 1, alive: true });
    }
  }

  const whiteLeft = state.pieces.some((p) => p.alive && p.type === "white");
  const blackLeft = state.pieces.some((p) => p.alive && p.type === "black");
  const queenLeft = state.pieces.some((p) => p.alive && p.type === "queen");

  const boardDone = pointMode
    ? !whiteLeft && !blackLeft && !queenLeft
    : (!whiteLeft || !blackLeft) && state.pendingQueenSeatIdx === null;

  if (boardDone) {
    if (state.pendingQueenSeatIdx !== null) {
      state.pendingQueenSeatIdx = null;
    }
    state.phase = "GAMEOVER";
    return buildResults(state);
  }

  const keepTurn =
    (validOwn && !hasFoul) ||
    (state.shotPocketedQueen && !state.shotStrikerFoul && state.pendingQueenSeatIdx === idx);

  if (!keepTurn) {
    state.activeSeatIdx = (state.activeSeatIdx + 1) % state.seats.length;
  }
  state.shotPocketedOwn = 0;
  state.shotPocketedOpp = 0;
  state.shotPocketedAny = 0;
  state.shotPocketedBlack = 0;
  state.shotPocketedWhite = 0;
  state.shotPocketedQueen = false;
  state.shotStrikerFoul = false;
  resetStrikerForTurn(state);

  const nextSeat = state.seats[state.activeSeatIdx]!;
  if (nextSeat.isBot) {
    state.phase = "AI_THINK";
    const delay = state.settings.difficulty === "easy" ? 900 : state.settings.difficulty === "medium" ? 650 : 420;
    state.aiReadyAt = now + delay;
  } else {
    state.phase = "AIM";
  }
  void teamMode;
  return undefined;
}

function computeAIShot(state: CarromState) {
  const aiSeat = state.seats[state.activeSeatIdx]!;
  const targets = state.pieces.filter(
    (p) => p.alive && p.type !== "striker" && (aiSeat.coinColor === "any" || p.type === aiSeat.coinColor || p.type === "queen")
  );
  const candidates: Array<{ pos: number; aimX: number; aimY: number; sx: number; sy: number; power: number; score: number }> = [];
  const diffFactor = state.settings.difficulty === "hard" ? 1.35 : state.settings.difficulty === "medium" ? 1.0 : 0.75;
  const side = aiSeat.side;
  const fixedX = side === "left" ? BASELINE_OFFSET : side === "right" ? 1000 - BASELINE_OFFSET : 500;
  const fixedY = side === "top" ? BASELINE_OFFSET : side === "bottom" ? 1000 - BASELINE_OFFSET : 500;

  for (const coin of targets) {
    const val = coin.type === "queen" ? 3 : coin.type === "white" ? 2 : 1.5;
    for (const pkt of POCKETS) {
      const dx = pkt.x - coin.x;
      const dy = pkt.y - coin.y;
      const distToPkt = Math.hypot(dx, dy) || 1;
      const ux = dx / distToPkt;
      const uy = dy / distToPkt;
      const gx = coin.x - ux * (COIN_RADIUS + STRIKER_RADIUS);
      const gy = coin.y - uy * (COIN_RADIUS + STRIKER_RADIUS);

      let pos = 500;
      let sx = fixedX;
      let sy = fixedY;
      if (side === "top" || side === "bottom") {
        if (side === "top" && gy < BASELINE_OFFSET + 20) continue;
        if (side === "bottom" && gy > 1000 - BASELINE_OFFSET - 20) continue;
        pos = Math.max(BASELINE_MIN, Math.min(BASELINE_MAX, gx));
        sx = pos;
      } else {
        if (side === "left" && gx < BASELINE_OFFSET + 20) continue;
        if (side === "right" && gx > 1000 - BASELINE_OFFSET - 20) continue;
        pos = Math.max(BASELINE_MIN, Math.min(BASELINE_MAX, gy));
        sy = pos;
      }
      const pathDist = Math.hypot(gx - sx, gy - sy) + distToPkt;
      const score = val * diffFactor - pathDist * 0.001 + 0.2;
      candidates.push({ pos, aimX: gx, aimY: gy, sx, sy, power: Math.min(0.95, Math.max(0.45, pathDist / 1100)), score });
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  const chosen = candidates[0] ?? {
    pos: 500,
    aimX: targets[0]?.x ?? 500,
    aimY: targets[0]?.y ?? 500,
    sx: fixedX,
    sy: fixedY,
    power: 0.6,
    score: 0,
  };
  const degErr = state.settings.difficulty === "easy" ? 12 : state.settings.difficulty === "medium" ? 5 : 1.5;
  const pwrErr = state.settings.difficulty === "easy" ? 0.25 : state.settings.difficulty === "medium" ? 0.12 : 0.04;
  const angle = Math.atan2(chosen.aimY - chosen.sy, chosen.aimX - chosen.sx) + ((Math.random() * 2 - 1) * degErr * Math.PI) / 180;
  const power = Math.max(0.25, Math.min(1, chosen.power * (1 + (Math.random() * 2 - 1) * pwrErr)));
  state.aiTargetPos = chosen.pos;
  state.aiShot = { angle, power };
}

export const carromServerModule: ServerGameModule<CarromState, CarromSettings> = {
  meta: CARROM_META,
  settingsSchema: carromSettingsSchema,
  defaultSettings: DEFAULT_CARROM_SETTINGS,

  initGame(players: RoomPlayer[], rawSettings: CarromSettings, now: number): CarromState {
    const settings: CarromSettings = {
      ...DEFAULT_CARROM_SETTINGS,
      ...rawSettings,
    };
    const humans = players.slice(0, 4);
    const wants4P =
      settings.gameMode === "team_2v2" ||
      settings.gameMode === "ffa_4p" ||
      (settings.gameMode === "freestyle" && settings.playerFormat === "2v2") ||
      humans.length > 2;
    const totalSeats = wants4P ? 4 : 2;
    const sides = SEAT_SIDES_BY_COUNT[totalSeats] ?? ["bottom", "top"];
    const p1Color: CoinColor = settings.humanColor ?? "white";
    const oppColor: CoinColor = p1Color === "white" ? "black" : "white";
    const isAnyColor =
      settings.gameMode === "point_1v1" ||
      settings.gameMode === "ffa_4p" ||
      settings.gameMode === "freestyle";
    const teamMode =
      settings.gameMode === "team_2v2" ||
      (settings.gameMode === "freestyle" && settings.playerFormat === "2v2");

    const seats: CarromSeat[] = [];
    for (let idx = 0; idx < totalSeats; idx++) {
      const p = humans[idx];
      const teamId: "A" | "B" | null = teamMode ? (idx % 2 === 0 ? "A" : "B") : null;
      const coinColor: CoinColor | "any" = isAnyColor
        ? "any"
        : totalSeats === 4
          ? idx === 0 || idx === 2
            ? p1Color
            : oppColor
          : idx === 0
            ? p1Color
            : oppColor;
      if (p) {
        seats.push({
          playerId: p.id,
          nickname: p.nickname,
          isBot: false,
          connected: p.connected,
          side: sides[idx]!,
          coinColor,
          teamId,
          score: 0,
          hasQueen: false,
        });
      } else {
        seats.push({
          playerId: `bot-${idx + 1}`,
          nickname: teamMode ? `Bot (${teamId})` : `Computer ${idx}`,
          isBot: true,
          connected: true,
          side: sides[idx]!,
          coinColor,
          teamId,
          score: 0,
          hasQueen: false,
        });
      }
    }

    const startIdx = humans.length > 1 ? Math.floor(Math.random() * seats.length) : 0;
    const state: CarromState = {
      settings: { ...settings },
      seats,
      activeSeatIdx: startIdx,
      turnSeq: 0,
      phase: seats[startIdx]?.isBot ? "AI_THINK" : "AIM",
      pot: 50,
      pieces: setupPieces(),
      shotPocketedOwn: 0,
      shotPocketedOpp: 0,
      shotPocketedAny: 0,
      shotPocketedBlack: 0,
      shotPocketedWhite: 0,
      shotPocketedQueen: false,
      shotStrikerFoul: false,
      pendingQueenSeatIdx: null,
      bannerText: "",
      bannerUntil: 0,
      lastTickAt: now,
      acc: 0,
      aiReadyAt: now + 500,
      aiTargetPos: 500,
      aiShot: { angle: Math.PI / 2, power: 0.6 },
      lastShot: null,
      lastSoundEvent: null,
    };
    resetStrikerForTurn(state);
    return state;
  },

  handleEvent(state: CarromState, playerId: string, eventType: string, payload: unknown, now: number) {
    const activeSeat = state.seats[state.activeSeatIdx];
    if (!activeSeat || activeSeat.playerId !== playerId || state.phase !== "AIM") {
      return { state, changed: false, error: "Not your turn" };
    }
    const striker = getStriker(state);
    if (!striker || !striker.alive) return { state, changed: false };
    const data = (payload ?? {}) as Record<string, unknown>;

    if (eventType === "slide") {
      const pos = typeof data.pos === "number" && Number.isFinite(data.pos) ? data.pos : 500;
      const clamped = Math.max(BASELINE_MIN, Math.min(BASELINE_MAX, pos));
      if (activeSeat.side === "bottom" || activeSeat.side === "top") striker.x = clamped;
      else striker.y = clamped;
      return { state, changed: true };
    }

    if (eventType === "shoot") {
      const dirX = Number(data.dirX);
      const dirY = Number(data.dirY);
      const power = Number(data.power);
      if (!Number.isFinite(dirX) || !Number.isFinite(dirY) || !Number.isFinite(power)) {
        return { state, changed: false, error: "Invalid shot" };
      }
      const len = Math.hypot(dirX, dirY) || 1;
      const nx = dirX / len;
      const ny = dirY / len;
      const clampedPower = Math.max(0.08, Math.min(1, power));
      striker.vx = nx * clampedPower * MAX_LAUNCH_SPEED;
      striker.vy = ny * clampedPower * MAX_LAUNCH_SPEED;
      state.lastShot = {
        seq: state.turnSeq,
        strikerX: striker.x,
        strikerY: striker.y,
        dirX: nx,
        dirY: ny,
        power: clampedPower,
      };
      state.phase = "SIMULATING";
      state.lastTickAt = now;
      state.lastSoundEvent = { kind: "launch", at: now };
      return { state, changed: true };
    }

    return { state, changed: false };
  },

  onTick(state: CarromState, now: number) {
    if (state.phase === "AIM" || state.phase === "GAMEOVER") {
      state.lastTickAt = now;
      return { state, changed: false };
    }

    const rawDt = Math.min(0.05, Math.max(0, (now - state.lastTickAt) / 1000));
    state.lastTickAt = now;

    if (state.phase === "AI_THINK") {
      if (now >= state.aiReadyAt) {
        computeAIShot(state);
        state.phase = "AI_SLIDE";
        return { state, changed: true };
      }
      return { state, changed: false };
    }

    if (state.phase === "AI_SLIDE") {
      const striker = getStriker(state);
      const aiSeat = state.seats[state.activeSeatIdx];
      if (striker && aiSeat) {
        const horiz = aiSeat.side === "top" || aiSeat.side === "bottom";
        const curr = horiz ? striker.x : striker.y;
        const diff = state.aiTargetPos - curr;
        if (Math.abs(diff) > 4) {
          const step = curr + Math.sign(diff) * Math.min(Math.abs(diff), 420 * rawDt);
          if (horiz) striker.x = step;
          else striker.y = step;
        } else {
          if (horiz) striker.x = state.aiTargetPos;
          else striker.y = state.aiTargetPos;
          const spd = state.aiShot.power * MAX_LAUNCH_SPEED;
          const dx = Math.cos(state.aiShot.angle);
          const dy = Math.sin(state.aiShot.angle);
          striker.vx = dx * spd;
          striker.vy = dy * spd;
          state.lastShot = {
            seq: state.turnSeq,
            strikerX: striker.x,
            strikerY: striker.y,
            dirX: dx,
            dirY: dy,
            power: state.aiShot.power,
          };
          state.phase = "SIMULATING";
          state.lastSoundEvent = { kind: "launch", at: now };
        }
        return { state, changed: true };
      }
    }

    if (state.phase === "SIMULATING") {
      state.acc += rawDt;
      while (state.acc >= FIXED_DT) {
        state.acc -= FIXED_DT;
        const striker = getStriker(state);
        const substeps = striker && Math.hypot(striker.vx, striker.vy) > 1500 ? 4 : 1;
        for (let sub = 0; sub < substeps; sub++) {
          stepPhysicsSubstep(state, FIXED_DT / substeps, now);
        }
      }
      const moving = state.pieces.some((p) => p.alive && (Math.abs(p.vx) > 0 || Math.abs(p.vy) > 0));
      if (!moving) {
        const finished = evaluateShotAndAdvanceTurn(state, now);
        return { state, changed: true, finished };
      }
      return { state, changed: true };
    }

    return { state, changed: false };
  },

  onPlayerDisconnect(state: CarromState, playerId: string) {
    const seat = state.seats.find((s) => s.playerId === playerId);
    if (!seat) return { state, changed: false };
    seat.connected = false;
    seat.isBot = true;
    return { state, changed: true };
  },

  onPlayerReconnect(state: CarromState, playerId: string) {
    const seat = state.seats.find((s) => s.playerId === playerId);
    if (!seat) return { state, changed: false };
    seat.connected = true;
    seat.isBot = false;
    return { state, changed: true };
  },

  viewFor(state: CarromState) {
    const now = Date.now();
    const teamMode = isTeamMode(state);
    return {
      gameMode: state.settings.gameMode,
      playerFormat: state.settings.playerFormat,
      isTeamMode: teamMode,
      isPointMode: isPointScoringMode(state.settings.gameMode),
      teamScores: teamMode
        ? { A: getTeamScore(state, "A"), B: getTeamScore(state, "B") }
        : null,
      pendingQueenSeatIdx: state.pendingQueenSeatIdx,
      phase: state.phase,
      turnSeq: state.turnSeq,
      seats: state.seats,
      activeSeatIdx: state.activeSeatIdx,
      pot: state.pot,
      pieces: state.pieces.filter((p) => p.alive).map((p) => ({
        id: p.id,
        type: p.type,
        x: Math.round(p.x * 10) / 10,
        y: Math.round(p.y * 10) / 10,
        r: p.r,
      })),
      bannerText: now < state.bannerUntil ? state.bannerText : "",
      lastShot: state.lastShot,
      lastSoundEvent: state.lastSoundEvent,
    };
  },
};
