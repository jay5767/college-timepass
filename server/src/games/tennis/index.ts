import { z } from "zod";
import type {
  GameMeta,
  GameRankingEntry,
  GameResultSummary,
  RoomPlayer,
} from "@ctp/shared";
import type { ServerGameModule } from "../../core/GameRegistry.js";

const CONFIG = {
  SINGLES_WIDTH: 10.97,
  COURT_LENGTH: 23.77,
  HALF_LENGTH: 11.885,
  HALF_WIDTH: 5.485,
  P1_Z: 11.885,
  P2_Z: -11.885,
  NET_CENTER_HEIGHT: 0.914,
  NET_POST_HEIGHT: 1.07,
  BALL_RADIUS: 0.033,
  GRAVITY: -9.8,
  AIR_DRAG: 0.15,
  GROUND_RESTITUTION: 0.75,
  BOUNCE_FRICTION: 0.85,
  NET_RESTITUTION: 0.3,
  REACH_DIST: 2.2,
  REACH_MIN_Y: 0.05,
  REACH_MAX_Y: 2.1,
  HIT_COOLDOWN_MS: 150,
  MAX_BALL_SPEED: 24,
  PLAYER_SPEED: 4,
  BOT_SPEED: 3.2,
  PHYSICS_DT: 1 / 120,
  AUTO_SERVE_MS: 2000,
  POINT_DELAY_MS: 1200,
  BOT_REACTION_MIN_MS: 150,
  BOT_REACTION_MAX_MS: 300,
  BOT_DIFFICULTY: {
    easy: { miss: 0.3, aimErr: 1.5 },
    medium: { miss: 0.12, aimErr: 0.8 },
    hard: { miss: 0.04, aimErr: 0.3 },
  },
} as const;

export interface TennisSettings {
  difficulty: "easy" | "medium" | "hard";
}

export interface TennisPlayerState {
  id: string;
  nickname: string;
  role: 1 | 2;
  isBot: boolean;
  x: number;
  targetX: number;
  aimX: number;
  aimZ: number;
  shotType: "flat" | "topspin";
  lastHitAt: number;
  swingUntil: number;
}

export interface TennisState {
  settings: TennisSettings;
  mode: "bot" | "human";
  matchState: "SERVE" | "PLAY" | "POINT_PAUSE" | "PAUSED" | "MATCH_OVER";
  serving: 1 | 2;
  pausedBy: string | null;
  pausePrevState: "SERVE" | "PLAY";
  serveTimerAt: number;
  pointResumeAt: number;
  lastTickAt: number;
  acc: number;
  players: { 1: TennisPlayerState; 2: TennisPlayerState };
  ball: {
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    vz: number;
    lastHitter: 1 | 2;
    bounceOnSide: number;
    inPlay: boolean;
    shotType: "flat" | "topspin";
    reachedApex: boolean;
  };
  score: {
    points: { 1: number; 2: number };
    games: { 1: number; 2: number };
  };
  bot: {
    reactionReadyAt: number;
    willSwing: boolean;
    decidedBallId: number;
    ballSeq: number;
  };
  lastEvent: { kind: string; player: number; at: number } | null;
  winnerRole: 1 | 2 | null;
}

export const tennisSettingsSchema = z.object({
  difficulty: z.enum(["easy", "medium", "hard"]),
});

const DEFAULT_TENNIS_SETTINGS: TennisSettings = {
  difficulty: "medium",
};

export const TENNIS_META: GameMeta = {
  id: "tennis",
  name: "Blue Ball Tennis",
  description:
    "3D WebGL tennis with webcam blue-object tracking, keyboard controls, bot & 1v1 online.",
  minPlayers: 1,
  maxPlayers: 2,
  soloAllowed: true,
  implemented: true,
  howToPlay: {
    summary:
      "Rally and win a 6-game tennis set! Move with your webcam blue object or A/D keys, aim with W/S or click, and swing with Space or tap.",
    steps: [
      "Hold a blue object in front of your webcam (or check Keyboard Only) to position your player along the baseline.",
      "Aim deeper/shorter with W/S or click/tap directly on the far court; press Q to switch between Flat and Topspin shots.",
      "Press Space, Enter, or click/tap to serve or return the ball!",
    ],
  },
  defaultSettings: { ...DEFAULT_TENNIS_SETTINGS },
  settingsSchema: [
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
  ],
};

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function netHeightAt(x: number): number {
  const t = clamp(Math.abs(x) / CONFIG.HALF_WIDTH, 0, 1);
  return CONFIG.NET_CENTER_HEIGHT + (CONFIG.NET_POST_HEIGHT - CONFIG.NET_CENTER_HEIGHT) * t;
}

function solveLaunch(
  hx: number,
  hy: number,
  hz: number,
  tx: number,
  tz: number,
  shotType: "flat" | "topspin",
  sign: 1 | -1
) {
  const d = Math.abs(tz - hz);
  const ts: number[] = [];
  for (let t = 1.1; t <= 2.201; t += 0.05) ts.push(Number(t.toFixed(2)));
  if (shotType === "topspin") ts.reverse();

  for (const T of ts) {
    const vz = (sign * d) / T;
    const vx = (tx - hx) / T;
    const vy = ((9.8 * T * T) / 2 - hy) / T;
    const tNet = Math.abs(hz) / Math.max(0.001, Math.abs(vz));
    const yNet = hy + vy * tNet - 4.9 * tNet * tNet;
    if (yNet < 1.214) continue;
    if (Math.hypot(vx, vy, vz) <= CONFIG.MAX_BALL_SPEED) {
      return { vx, vy, vz };
    }
  }

  const fallbackT = 1.8;
  const fd = Math.abs(sign * 7.5 - hz);
  return {
    vx: (0 - hx) / fallbackT,
    vy: ((9.8 * fallbackT * fallbackT) / 2 - hy) / fallbackT,
    vz: (sign * fd) / fallbackT,
  };
}

function resetServe(state: TennisState, now: number) {
  const p = state.players[state.serving];
  state.ball = {
    x: p.x,
    y: 1.05,
    z: state.serving === 1 ? CONFIG.P1_Z - 0.4 : CONFIG.P2_Z + 0.4,
    vx: 0,
    vy: 0,
    vz: 0,
    lastHitter: state.serving,
    bounceOnSide: 0,
    inPlay: false,
    shotType: "flat",
    reachedApex: false,
  };
  state.serveTimerAt = now + CONFIG.AUTO_SERVE_MS;
}

function performServe(state: TennisState, now: number) {
  if (state.matchState !== "SERVE") return;
  const srv = state.serving;
  const hitter = state.players[srv];
  state.ball.x = hitter.x;
  state.ball.y = 1.15;
  state.ball.z = srv === 1 ? CONFIG.P1_Z - 0.4 : CONFIG.P2_Z + 0.4;
  const tx = srv === 1 || !hitter.isBot ? hitter.aimX : (Math.random() * 2 - 1) * 3.5;
  const tz =
    srv === 1
      ? clamp(hitter.aimZ, -CONFIG.HALF_LENGTH + 1, -1.5)
      : hitter.isBot
        ? 7.5
        : clamp(hitter.aimZ, 1.5, CONFIG.HALF_LENGTH - 1);

  const vel = solveLaunch(
    state.ball.x,
    state.ball.y,
    state.ball.z,
    tx,
    tz,
    hitter.shotType,
    srv === 1 ? -1 : 1
  );
  state.ball.vx = vel.vx;
  state.ball.vy = vel.vy;
  state.ball.vz = vel.vz;
  state.ball.lastHitter = srv;
  state.ball.bounceOnSide = 0;
  state.ball.inPlay = true;
  state.ball.shotType = hitter.shotType;
  state.ball.reachedApex = false;
  hitter.lastHitAt = now;
  hitter.swingUntil = now + 250;
  state.bot.ballSeq += 1;
  state.matchState = "PLAY";
  state.lastEvent = { kind: "hit", player: srv, at: now };
}

function tryHitBall(state: TennisState, role: 1 | 2, now: number): boolean {
  if (state.matchState !== "PLAY") return false;
  const p = state.players[role];
  if (now - p.lastHitAt < CONFIG.HIT_COOLDOWN_MS) return false;
  const b = state.ball;
  const onSide = role === 1 ? b.z > 0 : b.z < 0;
  if (!onSide) return false;
  const pZ = role === 1 ? CONFIG.P1_Z : CONFIG.P2_Z;
  if (Math.hypot(b.x - p.x, b.z - pZ) > CONFIG.REACH_DIST) return false;
  if (b.y < CONFIG.REACH_MIN_Y || b.y > CONFIG.REACH_MAX_Y) return false;

  const vel = solveLaunch(b.x, b.y, b.z, p.aimX, p.aimZ, p.shotType, role === 1 ? -1 : 1);
  b.vx = vel.vx;
  b.vy = vel.vy;
  b.vz = vel.vz;
  b.lastHitter = role;
  b.bounceOnSide = 0;
  b.shotType = p.shotType;
  b.reachedApex = false;
  p.lastHitAt = now;
  p.swingUntil = now + 250;
  state.bot.ballSeq += 1;
  state.lastEvent = { kind: "hit", player: role, at: now };
  return true;
}

function buildResults(state: TennisState, winnerRole: 1 | 2): GameResultSummary {
  const p1 = state.players[1];
  const p2 = state.players[2];
  const rankings: GameRankingEntry[] = [p1, p2]
    .sort((a, b) => state.score.games[b.role] - state.score.games[a.role])
    .map((p, idx) => ({
      playerId: p.id,
      nickname: p.nickname,
      score: state.score.games[p.role],
      rank: idx + 1,
      isWinner: p.role === winnerRole,
      stats: `${state.score.games[p.role]} games`,
    }));
  const winner = state.players[winnerRole];
  return {
    gameId: "tennis",
    rankings,
    awards: [],
    summaryNote: `${winner.nickname} wins (${state.score.games[1]} - ${state.score.games[2]})`,
  };
}

function awardPoint(
  state: TennisState,
  winnerRole: 1 | 2,
  now: number,
  kind: string
): GameResultSummary | undefined {
  const loserRole: 1 | 2 = winnerRole === 1 ? 2 : 1;
  const pts = state.score.points;
  const games = state.score.games;
  let gameWon = false;

  if (pts[winnerRole] >= 3 && pts[loserRole] >= 3) {
    if (pts[winnerRole] === 4) gameWon = true;
    else if (pts[loserRole] === 4) pts[loserRole] = 3;
    else pts[winnerRole] = 4;
  } else if (pts[winnerRole] === 3) {
    gameWon = true;
  } else {
    pts[winnerRole] += 1;
  }

  if (gameWon) {
    pts[1] = 0;
    pts[2] = 0;
    games[winnerRole] += 1;
    state.serving = state.serving === 1 ? 2 : 1;
    state.lastEvent = { kind: "game", player: winnerRole, at: now };
    if (games[winnerRole] >= 6 && games[winnerRole] - games[loserRole] >= 2) {
      state.matchState = "MATCH_OVER";
      state.ball.inPlay = false;
      state.winnerRole = winnerRole;
      return buildResults(state, winnerRole);
    }
  } else {
    state.lastEvent = { kind, player: winnerRole, at: now };
  }

  state.matchState = "POINT_PAUSE";
  state.pointResumeAt = now + CONFIG.POINT_DELAY_MS;
  state.ball.inPlay = false;
  return undefined;
}

export const tennisServerModule: ServerGameModule<TennisState, TennisSettings> = {
  meta: TENNIS_META,
  settingsSchema: tennisSettingsSchema,
  defaultSettings: DEFAULT_TENNIS_SETTINGS,

  initGame(players: RoomPlayer[], settings: TennisSettings, now: number): TennisState {
    const p1 = players[0]!;
    const p2 = players[1];
    const mode: "bot" | "human" = p2 ? "human" : "bot";

    const state: TennisState = {
      settings: { ...settings },
      mode,
      matchState: "SERVE",
      serving: 1,
      pausedBy: null,
      pausePrevState: "SERVE",
      serveTimerAt: now + CONFIG.AUTO_SERVE_MS,
      pointResumeAt: 0,
      lastTickAt: now,
      acc: 0,
      players: {
        1: {
          id: p1.id,
          nickname: p1.nickname,
          role: 1,
          isBot: false,
          x: 0,
          targetX: 0,
          aimX: 0,
          aimZ: -8,
          shotType: "flat",
          lastHitAt: 0,
          swingUntil: 0,
        },
        2: {
          id: p2 ? p2.id : "bot-2",
          nickname: p2 ? p2.nickname : "Bot",
          role: 2,
          isBot: !p2,
          x: 0,
          targetX: 0,
          aimX: 0,
          aimZ: 8,
          shotType: "flat",
          lastHitAt: 0,
          swingUntil: 0,
        },
      },
      ball: {
        x: 0,
        y: 1.05,
        z: CONFIG.P1_Z - 0.4,
        vx: 0,
        vy: 0,
        vz: 0,
        lastHitter: 1,
        bounceOnSide: 0,
        inPlay: false,
        shotType: "flat",
        reachedApex: false,
      },
      score: { points: { 1: 0, 2: 0 }, games: { 1: 0, 2: 0 } },
      bot: { reactionReadyAt: 0, willSwing: false, decidedBallId: 0, ballSeq: 1 },
      lastEvent: null,
      winnerRole: null,
    };
    resetServe(state, now);
    return state;
  },

  handleEvent(state: TennisState, playerId: string, eventType: string, payload: unknown, now: number) {
    const role: 1 | 2 | null =
      state.players[1].id === playerId ? 1 : state.players[2].id === playerId ? 2 : null;
    if (!role) return { state, changed: false, error: "Not a player in this match" };
    const player = state.players[role];
    const data = (payload ?? {}) as Record<string, unknown>;

    if (eventType === "input") {
      const maxX = CONFIG.HALF_WIDTH - 1;
      if (typeof data.x === "number" && Number.isFinite(data.x)) {
        player.targetX = clamp(data.x, -maxX, maxX);
      }
      if (typeof data.aimX === "number" && Number.isFinite(data.aimX)) {
        player.aimX = clamp(data.aimX, -CONFIG.HALF_WIDTH, CONFIG.HALF_WIDTH);
      }
      if (typeof data.aimZ === "number" && Number.isFinite(data.aimZ)) {
        player.aimZ =
          role === 1
            ? clamp(data.aimZ, -CONFIG.HALF_LENGTH, -0.5)
            : clamp(data.aimZ, 0.5, CONFIG.HALF_LENGTH);
      }
      return { state, changed: true };
    }

    if (eventType === "shotType") {
      if (data.value === "flat" || data.value === "topspin") {
        player.shotType = data.value;
      }
      return { state, changed: true };
    }

    if (eventType === "hit" || eventType === "serve") {
      if (state.matchState === "SERVE" && state.serving === role) {
        performServe(state, now);
        return { state, changed: true };
      }
      if (eventType === "hit") {
        const hit = tryHitBall(state, role, now);
        return { state, changed: hit };
      }
      return { state, changed: false };
    }

    if (eventType === "pause") {
      if (state.matchState === "PLAY" || state.matchState === "SERVE") {
        state.pausePrevState = state.matchState;
        state.matchState = "PAUSED";
        state.pausedBy = playerId;
        return { state, changed: true };
      }
      return { state, changed: false };
    }

    if (eventType === "resume") {
      if (state.matchState === "PAUSED" && (state.mode === "bot" || state.pausedBy === playerId)) {
        state.matchState = state.pausePrevState;
        state.pausedBy = null;
        state.lastTickAt = now;
        return { state, changed: true };
      }
      return { state, changed: false };
    }

    return { state, changed: false, error: `Unknown event: ${eventType}` };
  },

  onTick(state: TennisState, now: number) {
    if (state.matchState === "PAUSED" || state.matchState === "MATCH_OVER") {
      state.lastTickAt = now;
      return { state, changed: false };
    }

    const rawDt = Math.min(0.05, Math.max(0, (now - state.lastTickAt) / 1000));
    state.lastTickAt = now;

    if (state.matchState === "POINT_PAUSE") {
      if (now >= state.pointResumeAt) {
        state.matchState = "SERVE";
        resetServe(state, now);
        return { state, changed: true };
      }
      return { state, changed: false };
    }

    const movePlayers = (dt: number) => {
      const maxX = CONFIG.HALF_WIDTH - 1;
      for (const r of [1, 2] as const) {
        const p = state.players[r];
        if (p.isBot) continue;
        const diff = p.targetX - p.x;
        const step = CONFIG.PLAYER_SPEED * dt;
        if (Math.abs(diff) <= step) p.x = p.targetX;
        else p.x += Math.sign(diff) * step;
        p.x = clamp(p.x, -maxX, maxX);
      }
    };

    if (state.matchState === "SERVE") {
      movePlayers(rawDt);
      state.ball.x = state.players[state.serving].x;
      if (now >= state.serveTimerAt) {
        performServe(state, now);
      }
      return { state, changed: true };
    }

    state.acc += rawDt;
    while (state.acc >= CONFIG.PHYSICS_DT) {
      state.acc -= CONFIG.PHYSICS_DT;
      const dt = CONFIG.PHYSICS_DT;
      movePlayers(dt);

      // Bot controller
      const botP = state.players[2];
      if (botP.isBot) {
        const maxX = CONFIG.HALF_WIDTH - 1;
        const diff = state.ball.x - botP.x;
        const step = CONFIG.BOT_SPEED * dt;
        if (Math.abs(diff) <= step) botP.x = state.ball.x;
        else botP.x += Math.sign(diff) * step;
        botP.x = clamp(botP.x, -maxX, maxX);

        const b = state.ball;
        if (
          b.z < 0 &&
          b.vz < 0 &&
          Math.hypot(b.x - botP.x, b.z - CONFIG.P2_Z) <= CONFIG.REACH_DIST &&
          b.y >= CONFIG.REACH_MIN_Y &&
          b.y <= CONFIG.REACH_MAX_Y
        ) {
          if (state.bot.decidedBallId !== state.bot.ballSeq) {
            state.bot.decidedBallId = state.bot.ballSeq;
            const lag =
              CONFIG.BOT_REACTION_MIN_MS +
              Math.random() * (CONFIG.BOT_REACTION_MAX_MS - CONFIG.BOT_REACTION_MIN_MS);
            state.bot.reactionReadyAt = now + lag;
            state.bot.willSwing = Math.random() >= CONFIG.BOT_DIFFICULTY[state.settings.difficulty].miss;
          }
          if (state.bot.willSwing && now >= state.bot.reactionReadyAt) {
            const tbl = CONFIG.BOT_DIFFICULTY[state.settings.difficulty];
            const cornerSign = Math.random() < 0.5 ? -1 : 1;
            botP.aimX = clamp(
              cornerSign * (2.5 + Math.random() * 2) + (Math.random() * 2 - 1) * tbl.aimErr,
              -CONFIG.HALF_WIDTH,
              CONFIG.HALF_WIDTH
            );
            botP.aimZ = clamp(8.5 + (Math.random() * 2 - 1) * tbl.aimErr, 2, CONFIG.HALF_LENGTH - 0.5);
            botP.shotType = Math.random() < 0.5 ? "flat" : "topspin";
            tryHitBall(state, 2, now);
          }
        }
      }

      const b = state.ball;
      if (!b.inPlay) continue;
      if (b.vy < 0) b.reachedApex = true;
      const extraG = b.shotType === "topspin" && b.reachedApex ? -2.0 : 0;
      b.vy += (CONFIG.GRAVITY + extraG) * dt;
      const drag = Math.max(0, 1 - CONFIG.AIR_DRAG * dt);
      b.vx *= drag;
      b.vy *= drag;
      b.vz *= drag;

      const prevZ = b.z;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt;

      if (b.y < CONFIG.BALL_RADIUS) {
        b.y = CONFIG.BALL_RADIUS;
        b.vy = Math.abs(b.vy) * CONFIG.GROUND_RESTITUTION;
        b.vx *= CONFIG.BOUNCE_FRICTION;
        b.vz *= CONFIG.BOUNCE_FRICTION;
        b.bounceOnSide += 1;
        state.lastEvent = { kind: "bounce", player: b.z >= 0 ? 1 : 2, at: now };

        if (Math.abs(b.x) > CONFIG.HALF_WIDTH || Math.abs(b.z) > CONFIG.HALF_LENGTH) {
          const finished = awardPoint(state, b.lastHitter === 1 ? 2 : 1, now, "fault");
          return { state, changed: true, finished };
        }
        if (b.bounceOnSide >= 2) {
          const sideP: 1 | 2 = b.z >= 0 ? 1 : 2;
          const finished = awardPoint(state, sideP === 1 ? 2 : 1, now, "point");
          return { state, changed: true, finished };
        }
      }

      if ((prevZ > 0 && b.z <= 0) || (prevZ < 0 && b.z >= 0)) {
        if (b.y < netHeightAt(b.x)) {
          b.z = prevZ > 0 ? CONFIG.BALL_RADIUS : -CONFIG.BALL_RADIUS;
          b.vz = -b.vz * CONFIG.NET_RESTITUTION;
          b.vx *= 0.5;
          b.vy *= 0.5;
          state.lastEvent = { kind: "net", player: b.lastHitter, at: now };
          if (Math.hypot(b.vx, b.vy, b.vz) < 1.0) {
            const finished = awardPoint(state, b.lastHitter === 1 ? 2 : 1, now, "fault");
            return { state, changed: true, finished };
          }
        }
      }

      const spd = Math.hypot(b.vx, b.vy, b.vz);
      if (spd > CONFIG.MAX_BALL_SPEED) {
        const sc = CONFIG.MAX_BALL_SPEED / spd;
        b.vx *= sc;
        b.vy *= sc;
        b.vz *= sc;
      }

      if (Math.abs(b.z) > CONFIG.HALF_LENGTH + 5 || Math.abs(b.x) > CONFIG.HALF_WIDTH + 5) {
        const finished = awardPoint(state, b.lastHitter === 1 ? 2 : 1, now, "fault");
        return { state, changed: true, finished };
      }
    }

    return { state, changed: true };
  },

  viewFor(state: TennisState, playerId: string) {
    const now = Date.now();
    const selfRole: 1 | 2 = state.players[2].id === playerId ? 2 : 1;
    return {
      t: now,
      mode: state.mode,
      selfRole,
      matchState: state.matchState,
      serving: state.serving,
      paused: state.matchState === "PAUSED",
      ball: { x: state.ball.x, y: state.ball.y, z: state.ball.z },
      players: [
        {
          x: state.players[1].x,
          aimX: state.players[1].aimX,
          aimZ: state.players[1].aimZ,
          swing: now < state.players[1].swingUntil,
        },
        {
          x: state.players[2].x,
          aimX: state.players[2].aimX,
          aimZ: state.players[2].aimZ,
          swing: now < state.players[2].swingUntil,
        },
      ],
      score: state.score,
      lastEvent: state.lastEvent,
      winnerRole: state.winnerRole,
      config: CONFIG,
    };
  },
};
