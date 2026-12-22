import { useCallback, useEffect, useRef, useState } from "react";
import { Menu, Shuffle, Trophy, Volume2, VolumeX, LogOut } from "lucide-react";
import type { GamePlayProps } from "../../registry/GameRegistry";
import { useSocket } from "../../context/SocketContext";

// ============================================================================
// 1. CONFIG
// ============================================================================
const CONFIG = {
  PITCH_WIDTH: 1120,
  PITCH_HEIGHT: 660,
  MARGIN_X: 74,
  MARGIN_Y: 66,
  PERSPECTIVE_INSET: 42, // 3/4 perspective narrowing at top edge
  GOAL_WIDTH: 140,
  GOAL_DEPTH: 40,
  PLAYER_RADIUS: 14,
  BALL_RADIUS: 8,
  PLAYER_SPEED: 225,
  SPRINT_MULTIPLIER: 1.42,
  BALL_FRICTION: 0.986,
  BOUNCE_RESTITUTION: 0.74,
  DRIBBLE_DISTANCE: 24,
  STEAL_COOLDOWN: 0.45,
  MAX_AIM_LENGTH: 195,
  MIN_SHOT_POWER: 290,
  MAX_SHOT_POWER: 900,
  MATCH_DURATION_SEC: 600, // 10:00 match clock
  CLOCK_RATE: 2.5, // 2.5x match clock speed (~4 real minutes for 10:00)
  HALFTIME_SEC: 300, // 5:00
  GOAL_CELEBRATION_MS: 2000,
  BANNER_MESSAGES: [
    "Preserve Rainforests",
    "Safeguard the North",
    "Protect Our Oceans",
    "Save Wildlife Habitats",
  ],
} as const;

// ============================================================================
// 2. TEAM DATA (33 National Teams)
// ============================================================================
interface TeamDef {
  id: string;
  name: string;
  code: string;
  primary: string;
  secondary: string;
  gk: string;
  flagColors: [string, string, string];
  flagLayout: "h3" | "v3" | "h2" | "cross" | "circle";
}

const TEAMS: Record<string, TeamDef> = {
  argentina: { id: "argentina", name: "Argentina", code: "ARG", primary: "#75aadb", secondary: "#ffffff", gk: "#16a34a", flagColors: ["#75aadb", "#ffffff", "#75aadb"], flagLayout: "h3" },
  brazil: { id: "brazil", name: "Brazil", code: "BRA", primary: "#facc15", secondary: "#16a34a", gk: "#1d4ed8", flagColors: ["#16a34a", "#facc15", "#1d4ed8"], flagLayout: "circle" },
  france: { id: "france", name: "France", code: "FRA", primary: "#1d4ed8", secondary: "#ffffff", gk: "#ea580c", flagColors: ["#1d4ed8", "#ffffff", "#dc2626"], flagLayout: "v3" },
  germany: { id: "germany", name: "Germany", code: "GER", primary: "#111827", secondary: "#f8fafc", gk: "#eab308", flagColors: ["#111827", "#dc2626", "#facc15"], flagLayout: "h3" },
  spain: { id: "spain", name: "Spain", code: "ESP", primary: "#dc2626", secondary: "#facc15", gk: "#0284c7", flagColors: ["#dc2626", "#facc15", "#dc2626"], flagLayout: "h3" },
  england: { id: "england", name: "England", code: "ENG", primary: "#f8fafc", secondary: "#1e3a8a", gk: "#16a34a", flagColors: ["#ffffff", "#dc2626", "#ffffff"], flagLayout: "cross" },
  portugal: { id: "portugal", name: "Portugal", code: "POR", primary: "#b91c1c", secondary: "#15803d", gk: "#0f172a", flagColors: ["#15803d", "#dc2626", "#facc15"], flagLayout: "v3" },
  netherlands: { id: "netherlands", name: "Netherlands", code: "NED", primary: "#f97316", secondary: "#111827", gk: "#0284c7", flagColors: ["#dc2626", "#ffffff", "#1d4ed8"], flagLayout: "h3" },
  italy: { id: "italy", name: "Italy", code: "ITA", primary: "#2563eb", secondary: "#ffffff", gk: "#eab308", flagColors: ["#16a34a", "#ffffff", "#dc2626"], flagLayout: "v3" },
  belgium: { id: "belgium", name: "Belgium", code: "BEL", primary: "#dc2626", secondary: "#111827", gk: "#eab308", flagColors: ["#111827", "#facc15", "#dc2626"], flagLayout: "v3" },
  croatia: { id: "croatia", name: "Croatia", code: "CRO", primary: "#ef4444", secondary: "#ffffff", gk: "#111827", flagColors: ["#dc2626", "#ffffff", "#1d4ed8"], flagLayout: "h3" },
  uruguay: { id: "uruguay", name: "Uruguay", code: "URU", primary: "#38bdf8", secondary: "#111827", gk: "#16a34a", flagColors: ["#ffffff", "#38bdf8", "#facc15"], flagLayout: "h3" },
  usa: { id: "usa", name: "USA", code: "USA", primary: "#f8fafc", secondary: "#1d4ed8", gk: "#dc2626", flagColors: ["#1d4ed8", "#ffffff", "#dc2626"], flagLayout: "h3" },
  mexico: { id: "mexico", name: "Mexico", code: "MEX", primary: "#15803d", secondary: "#dc2626", gk: "#f97316", flagColors: ["#15803d", "#ffffff", "#dc2626"], flagLayout: "v3" },
  japan: { id: "japan", name: "Japan", code: "JPN", primary: "#1e40af", secondary: "#ffffff", gk: "#eab308", flagColors: ["#ffffff", "#dc2626", "#ffffff"], flagLayout: "circle" },
  south_korea: { id: "south_korea", name: "South Korea", code: "KOR", primary: "#dc2626", secondary: "#1e3a8a", gk: "#16a34a", flagColors: ["#ffffff", "#dc2626", "#1d4ed8"], flagLayout: "circle" },
  morocco: { id: "morocco", name: "Morocco", code: "MAR", primary: "#b91c1c", secondary: "#15803d", gk: "#0284c7", flagColors: ["#dc2626", "#15803d", "#dc2626"], flagLayout: "circle" },
  senegal: { id: "senegal", name: "Senegal", code: "SEN", primary: "#f8fafc", secondary: "#16a34a", gk: "#eab308", flagColors: ["#16a34a", "#facc15", "#dc2626"], flagLayout: "v3" },
  nigeria: { id: "nigeria", name: "Nigeria", code: "NGA", primary: "#16a34a", secondary: "#ffffff", gk: "#111827", flagColors: ["#16a34a", "#ffffff", "#16a34a"], flagLayout: "v3" },
  ghana: { id: "ghana", name: "Ghana", code: "GHA", primary: "#f8fafc", secondary: "#dc2626", gk: "#15803d", flagColors: ["#dc2626", "#facc15", "#16a34a"], flagLayout: "h3" },
  cameroon: { id: "cameroon", name: "Cameroon", code: "CMR", primary: "#15803d", secondary: "#facc15", gk: "#dc2626", flagColors: ["#15803d", "#dc2626", "#facc15"], flagLayout: "v3" },
  canada: { id: "canada", name: "Canada", code: "CAN", primary: "#dc2626", secondary: "#ffffff", gk: "#111827", flagColors: ["#dc2626", "#ffffff", "#dc2626"], flagLayout: "v3" },
  australia: { id: "australia", name: "Australia", code: "AUS", primary: "#eab308", secondary: "#15803d", gk: "#1d4ed8", flagColors: ["#1e3a8a", "#ffffff", "#dc2626"], flagLayout: "h2" },
  saudi_arabia: { id: "saudi_arabia", name: "Saudi Arabia", code: "KSA", primary: "#15803d", secondary: "#ffffff", gk: "#111827", flagColors: ["#15803d", "#ffffff", "#15803d"], flagLayout: "h3" },
  iran: { id: "iran", name: "Iran", code: "IRN", primary: "#f8fafc", secondary: "#dc2626", gk: "#15803d", flagColors: ["#16a34a", "#ffffff", "#dc2626"], flagLayout: "h3" },
  ecuador: { id: "ecuador", name: "Ecuador", code: "ECU", primary: "#facc15", secondary: "#1d4ed8", gk: "#15803d", flagColors: ["#facc15", "#1d4ed8", "#dc2626"], flagLayout: "h3" },
  colombia: { id: "colombia", name: "Colombia", code: "COL", primary: "#facc15", secondary: "#1e3a8a", gk: "#dc2626", flagColors: ["#facc15", "#1d4ed8", "#dc2626"], flagLayout: "h3" },
  denmark: { id: "denmark", name: "Denmark", code: "DEN", primary: "#dc2626", secondary: "#ffffff", gk: "#111827", flagColors: ["#dc2626", "#ffffff", "#dc2626"], flagLayout: "cross" },
  switzerland: { id: "switzerland", name: "Switzerland", code: "SUI", primary: "#dc2626", secondary: "#ffffff", gk: "#0284c7", flagColors: ["#dc2626", "#ffffff", "#dc2626"], flagLayout: "cross" },
  poland: { id: "poland", name: "Poland", code: "POL", primary: "#f8fafc", secondary: "#dc2626", gk: "#15803d", flagColors: ["#ffffff", "#dc2626", "#dc2626"], flagLayout: "h2" },
  serbia: { id: "serbia", name: "Serbia", code: "SRB", primary: "#b91c1c", secondary: "#ffffff", gk: "#eab308", flagColors: ["#dc2626", "#1d4ed8", "#ffffff"], flagLayout: "h3" },
  wales: { id: "wales", name: "Wales", code: "WAL", primary: "#dc2626", secondary: "#16a34a", gk: "#111827", flagColors: ["#ffffff", "#16a34a", "#dc2626"], flagLayout: "h2" },
  turkey: { id: "turkey", name: "Turkey", code: "TUR", primary: "#dc2626", secondary: "#ffffff", gk: "#111827", flagColors: ["#dc2626", "#ffffff", "#dc2626"], flagLayout: "circle" },
};

const TEAM_LIST = Object.values(TEAMS);

type Difficulty = "easy" | "medium" | "hard";
type ScreenPhase = "SELECT" | "PLAYING" | "HALFTIME" | "FULLTIME";

interface PitchPlayer {
  id: string;
  number: number;
  side: "home" | "away";
  role: "gk" | "def" | "mid" | "fwd";
  x: number;
  y: number;
  vx: number;
  vy: number;
  homeX: number;
  homeY: number;
  facing: number;
  stride: number;
  dashTimer: number;
}

interface BallState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  ownerId: string | null;
  lastTouchSide: "home" | "away" | null;
  spinAngle: number;
  stealCooldown: number;
  pickupCooldown: number;
}

interface AimState {
  active: boolean;
  playerId: string | null;
  targetX: number;
  targetY: number;
}

interface TournamentBracket {
  round: 0 | 1 | 2;
  quarterFinals: [string, string][];
  semiFinals: [string | null, string | null][];
  finalMatch: [string | null, string | null];
  champion: string | null;
  userEliminated: boolean;
}

interface SimState {
  players: PitchPlayer[];
  ball: BallState;
  controlledId: string;
  aim: AimState;
  keys: Set<string>;
  touchMove: { x: number; y: number };
  homeScore: number;
  awayScore: number;
  timeRemaining: number;
  halfTimeTriggered: boolean;
  goalBannerTimer: number;
  goalScorerSide: "home" | "away" | null;
  crowdPulse: number;
  bannerIndex: number;
  bannerTimer: number;
  aiThinkCooldown: number;
}

// ============================================================================
// 3. WEB AUDIO SYNTHESIS
// ============================================================================
function createAudioEffects() {
  let ctx: AudioContext | null = null;
  const ensureCtx = () => {
    if (!ctx && typeof window !== "undefined") {
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtor) ctx = new AudioCtor();
    }
    if (ctx && ctx.state === "suspended") {
      void ctx.resume();
    }
    return ctx;
  };

  return {
    kick(muted: boolean) {
      if (muted) return;
      const c = ensureCtx();
      if (!c) return;
      const now = c.currentTime;
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(165, now);
      osc.frequency.exponentialRampToValueAtTime(44, now + 0.11);
      gain.gain.setValueAtTime(0.32, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      osc.connect(gain).connect(c.destination);
      osc.start(now);
      osc.stop(now + 0.12);
    },
    whistle(muted: boolean, long = false) {
      if (muted) return;
      const c = ensureCtx();
      if (!c) return;
      const now = c.currentTime;
      const dur = long ? 0.45 : 0.22;
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(2850, now);
      osc.frequency.setValueAtTime(3050, now + dur * 0.4);
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
      osc.connect(gain).connect(c.destination);
      osc.start(now);
      osc.stop(now + dur);
    },
    cheer(muted: boolean) {
      if (muted) return;
      const c = ensureCtx();
      if (!c) return;
      const now = c.currentTime;
      const bufferSize = Math.floor(c.sampleRate * 0.9);
      const buffer = c.createBuffer(1, bufferSize, c.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.sin((i / bufferSize) * Math.PI);
      }
      const src = c.createBufferSource();
      src.buffer = buffer;
      const filter = c.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.value = 950;
      const gain = c.createGain();
      gain.gain.setValueAtTime(0.24, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.9);
      src.connect(filter).connect(gain).connect(c.destination);
      src.start(now);
    },
  };
}

// ============================================================================
// 4. PERSPECTIVE & FORMATION HELPERS
// ============================================================================
function projectPoint(x: number, y: number): { x: number; y: number } {
  const minY = CONFIG.MARGIN_Y;
  const maxY = CONFIG.PITCH_HEIGHT - CONFIG.MARGIN_Y;
  const t = Math.max(0, Math.min(1, (y - minY) / (maxY - minY)));
  const inset = (1 - t) * CONFIG.PERSPECTIVE_INSET;
  const cx = CONFIG.PITCH_WIDTH / 2;
  const scaleX = (CONFIG.PITCH_WIDTH - CONFIG.MARGIN_X * 2 - inset * 2) / (CONFIG.PITCH_WIDTH - CONFIG.MARGIN_X * 2);
  return {
    x: cx + (x - cx) * scaleX,
    y,
  };
}

function unprojectPoint(px: number, py: number): { x: number; y: number } {
  const minY = CONFIG.MARGIN_Y;
  const maxY = CONFIG.PITCH_HEIGHT - CONFIG.MARGIN_Y;
  const t = Math.max(0, Math.min(1, (py - minY) / (maxY - minY)));
  const inset = (1 - t) * CONFIG.PERSPECTIVE_INSET;
  const cx = CONFIG.PITCH_WIDTH / 2;
  const scaleX = (CONFIG.PITCH_WIDTH - CONFIG.MARGIN_X * 2 - inset * 2) / (CONFIG.PITCH_WIDTH - CONFIG.MARGIN_X * 2);
  return {
    x: cx + (px - cx) / Math.max(0.4, scaleX),
    y: py,
  };
}

function createFormationPlayers(): PitchPlayer[] {
  const cx = CONFIG.PITCH_WIDTH / 2;
  const cy = CONFIG.PITCH_HEIGHT / 2;
  const leftX = CONFIG.MARGIN_X;
  const rightX = CONFIG.PITCH_WIDTH - CONFIG.MARGIN_X;

  const homeSpecs: Array<{ number: number; role: PitchPlayer["role"]; x: number; y: number }> = [
    { number: 1, role: "gk", x: leftX + 26, y: cy },
    { number: 4, role: "def", x: leftX + 185, y: cy - 115 },
    { number: 5, role: "def", x: leftX + 185, y: cy + 115 },
    { number: 8, role: "mid", x: cx - 135, y: cy - 55 },
    { number: 10, role: "fwd", x: cx - 50, y: cy + 20 },
  ];
  const awaySpecs: Array<{ number: number; role: PitchPlayer["role"]; x: number; y: number }> = [
    { number: 1, role: "gk", x: rightX - 26, y: cy },
    { number: 4, role: "def", x: rightX - 185, y: cy - 115 },
    { number: 5, role: "def", x: rightX - 185, y: cy + 115 },
    { number: 8, role: "mid", x: cx + 135, y: cy + 55 },
    { number: 9, role: "fwd", x: cx + 50, y: cy - 20 },
  ];

  const list: PitchPlayer[] = [];
  homeSpecs.forEach((s, i) => {
    list.push({
      id: `h${i}`,
      number: s.number,
      side: "home",
      role: s.role,
      x: s.x,
      y: s.y,
      vx: 0,
      vy: 0,
      homeX: s.x,
      homeY: s.y,
      facing: 0,
      stride: 0,
      dashTimer: 0,
    });
  });
  awaySpecs.forEach((s, i) => {
    list.push({
      id: `a${i}`,
      number: s.number,
      side: "away",
      role: s.role,
      x: s.x,
      y: s.y,
      vx: 0,
      vy: 0,
      homeX: s.x,
      homeY: s.y,
      facing: Math.PI,
      stride: 0,
      dashTimer: 0,
    });
  });
  return list;
}

function resetKickoff(sim: SimState) {
  sim.players = createFormationPlayers();
  sim.ball = {
    x: CONFIG.PITCH_WIDTH / 2,
    y: CONFIG.PITCH_HEIGHT / 2,
    vx: 0,
    vy: 0,
    ownerId: "h4",
    lastTouchSide: "home",
    spinAngle: 0,
    stealCooldown: 0.4,
    pickupCooldown: 0,
  };
  sim.controlledId = "h4";
  sim.aim = { active: false, playerId: null, targetX: 0, targetY: 0 };
}

function createInitialSim(): SimState {
  return {
    players: createFormationPlayers(),
    ball: {
      x: CONFIG.PITCH_WIDTH / 2,
      y: CONFIG.PITCH_HEIGHT / 2,
      vx: 0,
      vy: 0,
      ownerId: "h4",
      lastTouchSide: "home",
      spinAngle: 0,
      stealCooldown: 0.4,
      pickupCooldown: 0,
    },
    controlledId: "h4",
    aim: { active: false, playerId: null, targetX: 0, targetY: 0 },
    keys: new Set(),
    touchMove: { x: 0, y: 0 },
    homeScore: 0,
    awayScore: 0,
    timeRemaining: CONFIG.MATCH_DURATION_SEC,
    halfTimeTriggered: false,
    goalBannerTimer: 0,
    goalScorerSide: null,
    crowdPulse: 0,
    bannerIndex: 0,
    bannerTimer: 0,
    aiThinkCooldown: 0,
  };
}

// ============================================================================
// 5. PHYSICS & AI
// ============================================================================
function shootBall(
  sim: SimState,
  fromPlayer: PitchPlayer,
  targetX: number,
  targetY: number,
  powerNorm: number,
  onKick: () => void
) {
  const dx = targetX - fromPlayer.x;
  const dy = targetY - fromPlayer.y;
  const dist = Math.hypot(dx, dy) || 1;
  const speed =
    CONFIG.MIN_SHOT_POWER +
    Math.max(0.08, Math.min(1, powerNorm)) * (CONFIG.MAX_SHOT_POWER - CONFIG.MIN_SHOT_POWER);
  sim.ball.ownerId = null;
  sim.ball.pickupCooldown = 0.16;
  sim.ball.vx = (dx / dist) * speed;
  sim.ball.vy = (dy / dist) * speed;
  sim.ball.x = fromPlayer.x + (dx / dist) * (CONFIG.PLAYER_RADIUS + CONFIG.BALL_RADIUS + 4);
  sim.ball.y = fromPlayer.y + (dy / dist) * (CONFIG.PLAYER_RADIUS + CONFIG.BALL_RADIUS + 4);
  sim.ball.lastTouchSide = fromPlayer.side;
  fromPlayer.facing = Math.atan2(dy, dx);
  onKick();
}

function stepAI(
  sim: SimState,
  dt: number,
  difficulty: Difficulty,
  onKick: () => void
) {
  const diffCfg =
    difficulty === "hard"
      ? { speedMult: 1.04, pressDist: 300, thinkInterval: 0.14, shotError: 18 }
      : difficulty === "medium"
        ? { speedMult: 0.88, pressDist: 220, thinkInterval: 0.24, shotError: 42 }
        : { speedMult: 0.72, pressDist: 160, thinkInterval: 0.4, shotError: 72 };

  const cy = CONFIG.PITCH_HEIGHT / 2;
  const leftGoalX = CONFIG.MARGIN_X;
  const rightGoalX = CONFIG.PITCH_WIDTH - CONFIG.MARGIN_X;

  sim.aiThinkCooldown -= dt;
  const canThink = sim.aiThinkCooldown <= 0;
  if (canThink) sim.aiThinkCooldown = diffCfg.thinkInterval;

  const awayOutfield = sim.players.filter((p) => p.side === "away" && p.role !== "gk");
  let primaryChaserId = awayOutfield[0]?.id ?? "";
  let bestDist = Infinity;
  for (const p of awayOutfield) {
    const d = Math.hypot(sim.ball.x - p.x, sim.ball.y - p.y);
    if (d < bestDist) {
      bestDist = d;
      primaryChaserId = p.id;
    }
  }

  for (const p of sim.players) {
    if (p.id === sim.controlledId) continue;

    // Goalkeeper AI
    if (p.role === "gk") {
      const goalX = p.side === "home" ? leftGoalX + 22 : rightGoalX - 22;
      const clampedY = Math.max(
        cy - CONFIG.GOAL_WIDTH / 2 + 14,
        Math.min(cy + CONFIG.GOAL_WIDTH / 2 - 14, sim.ball.y)
      );
      const dx = goalX - p.x;
      const dy = clampedY - p.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 3) {
        const spd = CONFIG.PLAYER_SPEED * 0.96 * diffCfg.speedMult;
        p.vx = (dx / dist) * spd;
        p.vy = (dy / dist) * spd;
      } else {
        p.vx *= 0.7;
        p.vy *= 0.7;
      }

      if (sim.ball.ownerId === p.id && canThink) {
        const mates = sim.players.filter((m) => m.side === p.side && m.id !== p.id);
        const mate = mates[Math.floor(Math.random() * mates.length)];
        const targetX = mate ? mate.x : p.side === "home" ? rightGoalX - 180 : leftGoalX + 180;
        const targetY = mate ? mate.y : cy + (Math.random() - 0.5) * 140;
        shootBall(sim, p, targetX, targetY, 0.75, onKick);
      }
      continue;
    }

    // AI has the ball
    if (sim.ball.ownerId === p.id) {
      const attackGoalX = p.side === "home" ? rightGoalX : leftGoalX;
      const distToGoal = Math.hypot(attackGoalX - p.x, cy - p.y);
      const dx = attackGoalX - p.x;
      const dy = cy - p.y;
      const d = Math.hypot(dx, dy) || 1;
      const spd = CONFIG.PLAYER_SPEED * 0.9 * diffCfg.speedMult;
      p.vx = (dx / d) * spd;
      p.vy = (dy / d) * spd;

      if (canThink) {
        if (distToGoal < 265) {
          const aimY = cy + (Math.random() - 0.5) * (CONFIG.GOAL_WIDTH * 0.68 + diffCfg.shotError);
          shootBall(sim, p, attackGoalX, aimY, 0.86, onKick);
        } else {
          const pressured = sim.players.some(
            (other) => other.side !== p.side && Math.hypot(other.x - p.x, other.y - p.y) < 75
          );
          if (pressured) {
            const mates = sim.players.filter(
              (m) => m.side === p.side && m.id !== p.id && m.role !== "gk"
            );
            const forwardMate = mates.sort((a, b) =>
              p.side === "home" ? b.x - a.x : a.x - b.x
            )[0];
            if (forwardMate) {
              shootBall(
                sim,
                p,
                forwardMate.x + (p.side === "home" ? 24 : -24),
                forwardMate.y,
                0.56,
                onKick
              );
              if (p.side === "home") sim.controlledId = forwardMate.id;
            }
          }
        }
      }
      continue;
    }

    // Home AI teammates: move into open space & make forward runs
    if (p.side === "home") {
      const ballOwner = sim.players.find((x) => x.id === sim.ball.ownerId);
      const homeHasBall = ballOwner?.side === "home";
      const targetX = homeHasBall
        ? Math.min(rightGoalX - 85, p.homeX + 170)
        : p.homeX + (sim.ball.x - CONFIG.PITCH_WIDTH / 2) * 0.28;
      const targetY = p.homeY + (sim.ball.y - cy) * 0.25;
      const dx = targetX - p.x;
      const dy = targetY - p.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 14) {
        const spd = CONFIG.PLAYER_SPEED * 0.82;
        p.vx = (dx / dist) * spd;
        p.vy = (dy / dist) * spd;
      } else {
        p.vx *= 0.8;
        p.vy *= 0.8;
      }
      continue;
    }

    // Away AI outfield
    const distToBall = Math.hypot(sim.ball.x - p.x, sim.ball.y - p.y);
    if (p.id === primaryChaserId || distToBall < diffCfg.pressDist) {
      const dx = sim.ball.x - p.x;
      const dy = sim.ball.y - p.y;
      const d = Math.hypot(dx, dy) || 1;
      const spd = CONFIG.PLAYER_SPEED * diffCfg.speedMult;
      p.vx = (dx / d) * spd;
      p.vy = (dy / d) * spd;
    } else {
      const targetX = p.homeX + (sim.ball.x - CONFIG.PITCH_WIDTH / 2) * 0.3;
      const targetY = p.homeY + (sim.ball.y - cy) * 0.3;
      const dx = targetX - p.x;
      const dy = targetY - p.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 14) {
        const spd = CONFIG.PLAYER_SPEED * 0.78 * diffCfg.speedMult;
        p.vx = (dx / dist) * spd;
        p.vy = (dy / dist) * spd;
      } else {
        p.vx *= 0.8;
        p.vy *= 0.8;
      }
    }
  }
}

function stepPhysics(
  sim: SimState,
  dt: number,
  difficulty: Difficulty,
  sfx: { kick: () => void; cheer: () => void; whistle: () => void },
  onHalftime: () => void,
  onFulltime: () => void
) {
  sim.bannerTimer += dt;
  if (sim.bannerTimer >= 6) {
    sim.bannerTimer = 0;
    sim.bannerIndex = (sim.bannerIndex + 1) % CONFIG.BANNER_MESSAGES.length;
  }

  sim.ball.stealCooldown = Math.max(0, sim.ball.stealCooldown - dt);
  sim.ball.pickupCooldown = Math.max(0, sim.ball.pickupCooldown - dt);

  if (sim.goalBannerTimer > 0) {
    sim.goalBannerTimer -= dt * 1000;
    sim.crowdPulse += dt * 8;
    // Let ball settle in the back of the net during celebration
    sim.ball.x += sim.ball.vx * dt * 0.5;
    sim.ball.y += sim.ball.vy * dt * 0.5;
    sim.ball.vx *= 0.88;
    sim.ball.vy *= 0.88;
    if (sim.goalBannerTimer <= 0) {
      sim.goalBannerTimer = 0;
      sim.goalScorerSide = null;
      resetKickoff(sim);
      sfx.whistle();
    }
    return;
  }

  // Countdown timer (scaled by CLOCK_RATE)
  sim.timeRemaining = Math.max(0, sim.timeRemaining - dt * CONFIG.CLOCK_RATE);
  if (!sim.halfTimeTriggered && sim.timeRemaining <= CONFIG.HALFTIME_SEC) {
    sim.halfTimeTriggered = true;
    sfx.whistle();
    onHalftime();
    return;
  }
  if (sim.timeRemaining <= 0) {
    sfx.whistle();
    onFulltime();
    return;
  }

  // Controlled player movement (WASD / Arrows + Touch Joystick)
  const controlled = sim.players.find((p) => p.id === sim.controlledId);
  if (controlled) {
    if (controlled.dashTimer > 0) {
      controlled.dashTimer = Math.max(0, controlled.dashTimer - dt);
    } else if (sim.aim.active && sim.aim.playerId === controlled.id) {
      controlled.vx *= 0.6;
      controlled.vy *= 0.6;
    } else {
      let mx = sim.touchMove.x;
      let my = sim.touchMove.y;
      if (sim.keys.has("KeyA") || sim.keys.has("ArrowLeft")) mx -= 1;
      if (sim.keys.has("KeyD") || sim.keys.has("ArrowRight")) mx += 1;
      if (sim.keys.has("KeyW") || sim.keys.has("ArrowUp")) my -= 1;
      if (sim.keys.has("KeyS") || sim.keys.has("ArrowDown")) my += 1;
      const len = Math.hypot(mx, my);
      if (len > 0.05) {
        const sprint =
          sim.keys.has("ShiftLeft") || sim.keys.has("ShiftRight") ? CONFIG.SPRINT_MULTIPLIER : 1;
        controlled.vx = (mx / Math.max(1, len)) * CONFIG.PLAYER_SPEED * sprint;
        controlled.vy = (my / Math.max(1, len)) * CONFIG.PLAYER_SPEED * sprint;
      } else {
        controlled.vx *= 0.72;
        controlled.vy *= 0.72;
      }
    }
  }

  stepAI(sim, dt, difficulty, sfx.kick);

  const minX = CONFIG.MARGIN_X;
  const maxX = CONFIG.PITCH_WIDTH - CONFIG.MARGIN_X;
  const minY = CONFIG.MARGIN_Y;
  const maxY = CONFIG.PITCH_HEIGHT - CONFIG.MARGIN_Y;

  for (const p of sim.players) {
    p.x = Math.max(minX + 6, Math.min(maxX - 6, p.x + p.vx * dt));
    p.y = Math.max(minY + 6, Math.min(maxY - 6, p.y + p.vy * dt));
    const speed = Math.hypot(p.vx, p.vy);
    if (speed > 18) {
      p.facing = Math.atan2(p.vy, p.vx);
      p.stride += dt * (speed / 20);
    }
  }

  // Player-to-player collision separation
  for (let i = 0; i < sim.players.length; i++) {
    for (let j = i + 1; j < sim.players.length; j++) {
      const a = sim.players[i]!;
      const b = sim.players[j]!;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      const minDist = CONFIG.PLAYER_RADIUS * 1.95;
      if (dist > 0.01 && dist < minDist) {
        const push = (minDist - dist) * 0.5;
        const nx = dx / dist;
        const ny = dy / dist;
        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;
      }
    }
  }

  // Ball ownership / dribble / steal with cooldown
  const owner = sim.players.find((p) => p.id === sim.ball.ownerId);
  if (owner) {
    sim.ball.x = owner.x + Math.cos(owner.facing) * (CONFIG.PLAYER_RADIUS + CONFIG.BALL_RADIUS + 2);
    sim.ball.y = owner.y + Math.sin(owner.facing) * (CONFIG.PLAYER_RADIUS + CONFIG.BALL_RADIUS + 2);
    sim.ball.vx = owner.vx;
    sim.ball.vy = owner.vy;
    sim.ball.spinAngle += Math.hypot(owner.vx, owner.vy) * dt * 0.14;

    if (sim.ball.stealCooldown <= 0) {
      for (const challenger of sim.players) {
        if (challenger.side === owner.side) continue;
        if (Math.hypot(challenger.x - sim.ball.x, challenger.y - sim.ball.y) < CONFIG.PLAYER_RADIUS + 6) {
          sim.ball.ownerId = challenger.id;
          sim.ball.lastTouchSide = challenger.side;
          sim.ball.stealCooldown = CONFIG.STEAL_COOLDOWN;
          if (challenger.side === "home") sim.controlledId = challenger.id;
          sfx.kick();
          break;
        }
      }
    }
  } else {
    sim.ball.x += sim.ball.vx * dt;
    sim.ball.y += sim.ball.vy * dt;
    const damp = Math.pow(CONFIG.BALL_FRICTION, dt * 60);
    sim.ball.vx *= damp;
    sim.ball.vy *= damp;
    sim.ball.spinAngle += Math.hypot(sim.ball.vx, sim.ball.vy) * dt * 0.14;

    // Auto-switch controlled home player to closest home outfielder when ball is loose
    if (sim.ball.pickupCooldown <= 0) {
      const ballSpeed = Math.hypot(sim.ball.vx, sim.ball.vy);
      for (const p of sim.players) {
        const dist = Math.hypot(p.x - sim.ball.x, p.y - sim.ball.y);
        if (dist < CONFIG.DRIBBLE_DISTANCE) {
          if (p.role === "gk" && ballSpeed > 260) {
            sim.ball.vx = (p.side === "home" ? 1 : -1) * Math.abs(sim.ball.vx) * 0.58;
            sim.ball.vy += (Math.random() - 0.5) * 190;
            sim.ball.pickupCooldown = 0.15;
            sfx.kick();
          } else if (ballSpeed < 640) {
            sim.ball.ownerId = p.id;
            sim.ball.lastTouchSide = p.side;
            sim.ball.stealCooldown = CONFIG.STEAL_COOLDOWN;
            if (p.side === "home") sim.controlledId = p.id;
          }
          break;
        }
      }
    }
  }

  // Goalposts & Goal detection
  const cy = CONFIG.PITCH_HEIGHT / 2;
  const goalTop = cy - CONFIG.GOAL_WIDTH / 2;
  const goalBot = cy + CONFIG.GOAL_WIDTH / 2;

  const posts = [
    { x: minX, y: goalTop },
    { x: minX, y: goalBot },
    { x: maxX, y: goalTop },
    { x: maxX, y: goalBot },
  ];
  for (const post of posts) {
    const dx = sim.ball.x - post.x;
    const dy = sim.ball.y - post.y;
    const dist = Math.hypot(dx, dy);
    const minDist = CONFIG.BALL_RADIUS + 5;
    if (dist > 0.01 && dist < minDist) {
      const nx = dx / dist;
      const ny = dy / dist;
      sim.ball.x = post.x + nx * minDist;
      sim.ball.y = post.y + ny * minDist;
      const dot = sim.ball.vx * nx + sim.ball.vy * ny;
      if (dot < 0) {
        sim.ball.vx = (sim.ball.vx - 2 * dot * nx) * 0.85;
        sim.ball.vy = (sim.ball.vy - 2 * dot * ny) * 0.85;
        sfx.kick();
      }
    }
  }

  if (sim.ball.y - CONFIG.BALL_RADIUS < minY) {
    sim.ball.y = minY + CONFIG.BALL_RADIUS;
    sim.ball.vy = Math.abs(sim.ball.vy) * CONFIG.BOUNCE_RESTITUTION;
  } else if (sim.ball.y + CONFIG.BALL_RADIUS > maxY) {
    sim.ball.y = maxY - CONFIG.BALL_RADIUS;
    sim.ball.vy = -Math.abs(sim.ball.vy) * CONFIG.BOUNCE_RESTITUTION;
  }

  const inGoalMouth = sim.ball.y > goalTop && sim.ball.y < goalBot;
  if (sim.ball.x < minX) {
    if (inGoalMouth) {
      sim.awayScore += 1;
      sim.goalScorerSide = "away";
      sim.goalBannerTimer = CONFIG.GOAL_CELEBRATION_MS;
      sim.ball.ownerId = null;
      sfx.cheer();
      return;
    }
    sim.ball.x = minX + CONFIG.BALL_RADIUS;
    sim.ball.vx = Math.abs(sim.ball.vx) * CONFIG.BOUNCE_RESTITUTION;
  } else if (sim.ball.x > maxX) {
    if (inGoalMouth) {
      sim.homeScore += 1;
      sim.goalScorerSide = "home";
      sim.goalBannerTimer = CONFIG.GOAL_CELEBRATION_MS;
      sim.ball.ownerId = null;
      sfx.cheer();
      return;
    }
    sim.ball.x = maxX - CONFIG.BALL_RADIUS;
    sim.ball.vx = -Math.abs(sim.ball.vx) * CONFIG.BOUNCE_RESTITUTION;
  }
}

// ============================================================================
// 6. RENDERING (3/4 PERSPECTIVE PITCH, ANIMATED SPRITES, AIM LINE)
// ============================================================================
function drawStarburst(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  const spikes = 7;
  for (let i = 0; i < spikes * 2; i++) {
    const rad = i % 2 === 0 ? r : r * 0.48;
    const a = (i * Math.PI) / spikes;
    const px = x + Math.cos(a) * rad;
    const py = y + Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawPerspectiveGoalNet(
  ctx: CanvasRenderingContext2D,
  isLeft: boolean,
  goalTop: number,
  goalBot: number
) {
  const edgeX = isLeft ? CONFIG.MARGIN_X : CONFIG.PITCH_WIDTH - CONFIG.MARGIN_X;
  const backX = isLeft ? edgeX - CONFIG.GOAL_DEPTH : edgeX + CONFIG.GOAL_DEPTH;

  const pTopFront = projectPoint(edgeX, goalTop);
  const pBotFront = projectPoint(edgeX, goalBot);
  const pTopBack = projectPoint(backX, goalTop);
  const pBotBack = projectPoint(backX, goalBot);

  ctx.save();
  ctx.fillStyle = "rgba(255,255,255,0.13)";
  ctx.beginPath();
  ctx.moveTo(pTopFront.x, pTopFront.y - 12);
  ctx.lineTo(pTopBack.x, pTopBack.y - 8);
  ctx.lineTo(pBotBack.x, pBotBack.y - 4);
  ctx.lineTo(pBotFront.x, pBotFront.y);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = "rgba(255,255,255,0.35)";
  ctx.lineWidth = 1;
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    ctx.beginPath();
    ctx.moveTo(pTopFront.x + (pBotFront.x - pTopFront.x) * t, pTopFront.y - 12 + (pBotFront.y - (pTopFront.y - 12)) * t);
    ctx.lineTo(pTopBack.x + (pBotBack.x - pTopBack.x) * t, pTopBack.y - 8 + (pBotBack.y - 4 - (pTopBack.y - 8)) * t);
    ctx.stroke();
  }

  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(pTopFront.x, pTopFront.y);
  ctx.lineTo(pTopFront.x, pTopFront.y - 12);
  ctx.lineTo(pTopBack.x, pTopBack.y - 8);
  ctx.lineTo(pBotBack.x, pBotBack.y - 4);
  ctx.lineTo(pBotFront.x, pBotFront.y);
  ctx.stroke();
  ctx.restore();
}

function drawStylizedPlayer(
  ctx: CanvasRenderingContext2D,
  p: PitchPlayer,
  team: TeamDef,
  isControlled: boolean
) {
  const proj = projectPoint(p.x, p.y);
  ctx.save();
  ctx.translate(proj.x, proj.y);

  // Ground shadow
  ctx.fillStyle = "rgba(0,0,0,0.32)";
  ctx.beginPath();
  ctx.ellipse(0, 12, 11, 5, 0, 0, Math.PI * 2);
  ctx.fill();

  const kit = p.role === "gk" ? team.gk : team.primary;
  const shorts = team.secondary;
  const swing = Math.sin(p.stride) * 5.5;

  // Running legs
  ctx.strokeStyle = "#f1c27d";
  ctx.lineWidth = 3.5;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(-3, 4);
  ctx.lineTo(-4 + swing, 12);
  ctx.moveTo(3, 4);
  ctx.lineTo(4 - swing, 12);
  ctx.stroke();

  // Shorts
  ctx.fillStyle = shorts;
  ctx.fillRect(-6, 1, 12, 6);

  // Jersey torso
  ctx.fillStyle = kit;
  ctx.strokeStyle = "rgba(0,0,0,0.5)";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.roundRect(-7.5, -9, 15, 12, 3);
  ctx.fill();
  ctx.stroke();

  // Head
  ctx.fillStyle = "#e0ac69";
  ctx.beginPath();
  ctx.arc(0, -13, 5, 0, Math.PI * 2);
  ctx.fill();

  // Controlled ring
  if (isControlled) {
    ctx.strokeStyle = "#14b8a6";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.ellipse(0, 12, 15, 7, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.restore();
}

function renderMatchFrame(
  ctx: CanvasRenderingContext2D,
  sim: SimState,
  homeTeam: TeamDef,
  awayTeam: TeamDef
) {
  const W = CONFIG.PITCH_WIDTH;
  const H = CONFIG.PITCH_HEIGHT;
  const mx = CONFIG.MARGIN_X;
  const my = CONFIG.MARGIN_Y;
  const maxX = W - mx;
  const maxY = H - my;
  const cy = H / 2;

  // Stadium & crowd dots
  ctx.fillStyle = "#082914";
  ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 72; i++) {
    const cx = (i * 97) % W;
    const cyDot = i % 2 === 0 ? 18 + ((i * 13) % 28) : H - 18 - ((i * 11) % 28);
    ctx.fillStyle = i % 3 === 0 ? "rgba(255,255,255,0.09)" : "rgba(16,185,129,0.14)";
    ctx.beginPath();
    ctx.arc(cx, cyDot + Math.sin(sim.crowdPulse + i) * 1.5, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  // 3/4 Perspective striped grass
  const stripeCount = 12;
  const pw = maxX - mx;
  const stripeW = pw / stripeCount;
  for (let i = 0; i < stripeCount; i++) {
    const x1 = mx + i * stripeW;
    const x2 = x1 + stripeW + 1;
    const tl = projectPoint(x1, my);
    const tr = projectPoint(x2, my);
    const br = projectPoint(x2, maxY);
    const bl = projectPoint(x1, maxY);
    ctx.fillStyle = i % 2 === 0 ? "#246b26" : "#2f7d2f";
    ctx.beginPath();
    ctx.moveTo(tl.x, tl.y);
    ctx.lineTo(tr.x, tr.y);
    ctx.lineTo(br.x, br.y);
    ctx.lineTo(bl.x, bl.y);
    ctx.closePath();
    ctx.fill();
  }

  // Globe watermark inside center circle
  const centerP = projectPoint(W / 2, cy);
  ctx.save();
  ctx.fillStyle = "rgba(0,0,0,0.11)";
  ctx.beginPath();
  ctx.ellipse(centerP.x, centerP.y, 76, 66, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Perspective white pitch lines
  const pTL = projectPoint(mx, my);
  const pTR = projectPoint(maxX, my);
  const pBR = projectPoint(maxX, maxY);
  const pBL = projectPoint(mx, maxY);
  const pMidTop = projectPoint(W / 2, my);
  const pMidBot = projectPoint(W / 2, maxY);

  ctx.strokeStyle = "rgba(255,255,255,0.88)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(pTL.x, pTL.y);
  ctx.lineTo(pTR.x, pTR.y);
  ctx.lineTo(pBR.x, pBR.y);
  ctx.lineTo(pBL.x, pBL.y);
  ctx.closePath();
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(pMidTop.x, pMidTop.y);
  ctx.lineTo(pMidBot.x, pMidBot.y);
  ctx.stroke();

  ctx.beginPath();
  ctx.ellipse(centerP.x, centerP.y, 86, 74, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Penalty boxes (projected)
  const drawProjRect = (rx1: number, ry1: number, rx2: number, ry2: number) => {
    const a = projectPoint(rx1, ry1);
    const b = projectPoint(rx2, ry1);
    const c = projectPoint(rx2, ry2);
    const d = projectPoint(rx1, ry2);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineTo(c.x, c.y);
    ctx.lineTo(d.x, d.y);
    ctx.closePath();
    ctx.stroke();
  };
  drawProjRect(mx, cy - 135, mx + 118, cy + 135);
  drawProjRect(mx, cy - 68, mx + 44, cy + 68);
  drawProjRect(maxX - 118, cy - 135, maxX, cy + 135);
  drawProjRect(maxX - 44, cy - 68, maxX, cy + 68);

  // Perspective goal nets
  drawPerspectiveGoalNet(ctx, true, cy - CONFIG.GOAL_WIDTH / 2, cy + CONFIG.GOAL_WIDTH / 2);
  drawPerspectiveGoalNet(ctx, false, cy - CONFIG.GOAL_WIDTH / 2, cy + CONFIG.GOAL_WIDTH / 2);

  // Starburst + Teal aim line + Green arrow
  const controlled = sim.players.find((p) => p.id === sim.controlledId);
  if (controlled && sim.ball.ownerId === controlled.id) {
    const cp = projectPoint(controlled.x, controlled.y);
    drawStarburst(ctx, cp.x, cp.y + 11, 13, "#14b8a6");
  }

  if (sim.aim.active && controlled) {
    const dx = sim.aim.targetX - controlled.x;
    const dy = sim.aim.targetY - controlled.y;
    const rawLen = Math.hypot(dx, dy);
    const len = Math.min(CONFIG.MAX_AIM_LENGTH, rawLen);
    if (rawLen > 4) {
      const ux = dx / rawLen;
      const uy = dy / rawLen;
      const startP = projectPoint(controlled.x, controlled.y);
      const endP = projectPoint(controlled.x + ux * len, controlled.y + uy * len);

      ctx.save();
      ctx.strokeStyle = "#14b8a6";
      ctx.lineWidth = 4;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(startP.x, startP.y + 8);
      ctx.lineTo(endP.x, endP.y);
      ctx.stroke();

      const angle = Math.atan2(endP.y - (startP.y + 8), endP.x - startP.x);
      ctx.strokeStyle = "#22c55e";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(endP.x, endP.y);
      ctx.lineTo(endP.x - Math.cos(angle - 0.5) * 18, endP.y - Math.sin(angle - 0.5) * 18);
      ctx.moveTo(endP.x, endP.y);
      ctx.lineTo(endP.x - Math.cos(angle + 0.5) * 18, endP.y - Math.sin(angle + 0.5) * 18);
      ctx.stroke();
      ctx.restore();
    }
  }

  // Players sorted by Y
  const sortedPlayers = [...sim.players].sort((a, b) => a.y - b.y);
  for (const p of sortedPlayers) {
    drawStylizedPlayer(ctx, p, p.side === "home" ? homeTeam : awayTeam, p.id === sim.controlledId);
  }

  // Ball (projected)
  const bp = projectPoint(sim.ball.x, sim.ball.y);
  ctx.save();
  ctx.fillStyle = "rgba(0,0,0,0.3)";
  ctx.beginPath();
  ctx.ellipse(bp.x, bp.y + 5, 7, 3.5, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.translate(bp.x, bp.y);
  ctx.rotate(sim.ball.spinAngle);
  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "#111827";
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(0, 0, CONFIG.BALL_RADIUS, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#111827";
  ctx.beginPath();
  ctx.arc(0, 0, 2.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// ============================================================================
// 7. REACT COMPONENT & UI OVERLAYS
// ============================================================================
function FlagPill({ team, size = 22 }: { team: TeamDef; size?: number }) {
  const [c1, c2, c3] = team.flagColors;
  return (
    <span
      className="inline-block shrink-0 rounded-full border border-white/60 overflow-hidden"
      style={{
        width: size,
        height: size,
        background:
          team.flagLayout === "v3"
            ? `linear-gradient(90deg, ${c1} 33%, ${c2} 33%, ${c2} 66%, ${c3} 66%)`
            : `linear-gradient(180deg, ${c1} 33%, ${c2} 33%, ${c2} 66%, ${c3} 66%)`,
      }}
    />
  );
}

function formatTimer(sec: number): string {
  const s = Math.ceil(sec);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}

export function FootballPlay(_props: GamePlayProps) {
  const { leaveRoom } = useSocket();
  const [phase, setPhase] = useState<ScreenPhase>("SELECT");
  const [homeId, setHomeId] = useState("argentina");
  const [awayId, setAwayId] = useState("germany");
  const [difficulty, setDifficulty] = useState<Difficulty>("medium");
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(false);
  const [tournament, setTournament] = useState<TournamentBracket | null>(null);
  const [isTouchDevice, setIsTouchDevice] = useState(false);
  const [joystickUI, setJoystickUI] = useState({ active: false, bx: 0, by: 0, kx: 0, ky: 0 });
  const [hud, setHud] = useState({
    homeScore: 0,
    awayScore: 0,
    timeRemaining: CONFIG.MATCH_DURATION_SEC as number,
    goalSide: null as "home" | "away" | null,
    bannerMsg: CONFIG.BANNER_MESSAGES[0] as string,
  });

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const simRef = useRef<SimState>(createInitialSim());
  const audioRef = useRef(createAudioEffects());
  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const diffRef = useRef(difficulty);
  diffRef.current = difficulty;
  const joystickTouchIdRef = useRef<number | null>(null);
  const joystickOriginRef = useRef({ x: 0, y: 0 });

  const homeTeam = TEAMS[homeId] ?? TEAMS.argentina!;
  const awayTeam = TEAMS[awayId] ?? TEAMS.germany!;

  useEffect(() => {
    const coarse =
      window.matchMedia?.("(pointer: coarse)").matches ||
      "ontouchstart" in window ||
      navigator.maxTouchPoints > 0;
    setIsTouchDevice(coarse);

    const id = "ctp-oswald-font";
    if (!document.getElementById(id)) {
      const link = document.createElement("link");
      link.id = id;
      link.rel = "stylesheet";
      link.href = "https://fonts.googleapis.com/css2?family=Oswald:wght@500;700&display=swap";
      document.head.appendChild(link);
    }
  }, []);

  const startMatch = useCallback((hId: string, aId: string, bracket: TournamentBracket | null = null) => {
    setHomeId(hId);
    setAwayId(aId);
    setTournament(bracket);
    simRef.current = createInitialSim();
    setPaused(false);
    setPhase("PLAYING");
    setHud({
      homeScore: 0,
      awayScore: 0,
      timeRemaining: CONFIG.MATCH_DURATION_SEC,
      goalSide: null,
      bannerMsg: CONFIG.BANNER_MESSAGES[0],
    });
    audioRef.current.whistle(mutedRef.current, false);
  }, []);

  const startQuickMatch = () => {
    const pool = TEAM_LIST.filter((t) => t.id !== homeId);
    const pick = pool[Math.floor(Math.random() * pool.length)] ?? TEAMS.germany!;
    startMatch(homeId, pick.id, null);
  };

  const startTournament = () => {
    const others = TEAM_LIST.filter((t) => t.id !== homeId).sort(() => Math.random() - 0.5).slice(0, 7);
    const eight = [homeId, ...others.map((t) => t.id)];
    const bracket: TournamentBracket = {
      round: 0,
      quarterFinals: [
        [eight[0]!, eight[1]!],
        [eight[2]!, eight[3]!],
        [eight[4]!, eight[5]!],
        [eight[6]!, eight[7]!],
      ],
      semiFinals: [
        [null, null],
        [null, null],
      ],
      finalMatch: [null, null],
      champion: null,
      userEliminated: false,
    };
    startMatch(eight[0]!, eight[1]!, bracket);
  };

  const advanceTournament = useCallback((winnerSide: "home" | "away") => {
    setTournament((prev) => {
      if (!prev) return null;
      const userWon = winnerSide === "home";
      const pickRandomWinner = (a: string, b: string) => (Math.random() < 0.5 ? a : b);

      if (prev.round === 0) {
        const qfWinners = [
          userWon ? prev.quarterFinals[0][0] : prev.quarterFinals[0][1],
          pickRandomWinner(prev.quarterFinals[1][0], prev.quarterFinals[1][1]),
          pickRandomWinner(prev.quarterFinals[2][0], prev.quarterFinals[2][1]),
          pickRandomWinner(prev.quarterFinals[3][0], prev.quarterFinals[3][1]),
        ];
        return {
          ...prev,
          round: 1,
          semiFinals: [
            [qfWinners[0]!, qfWinners[1]!],
            [qfWinners[2]!, qfWinners[3]!],
          ],
          userEliminated: !userWon,
        };
      }
      if (prev.round === 1) {
        const sf0 = prev.semiFinals[0]!;
        const sf1 = prev.semiFinals[1]!;
        const w0 = userWon ? sf0[0]! : sf0[1]!;
        const w1 = pickRandomWinner(sf1[0]!, sf1[1]!);
        return {
          ...prev,
          round: 2,
          finalMatch: [w0, w1],
          userEliminated: !userWon,
        };
      }
      const f = prev.finalMatch;
      return {
        ...prev,
        champion: userWon ? f[0] : f[1],
        userEliminated: !userWon,
      };
    });
  }, []);

  // Keyboard bindings (WASD / Arrows + Shift sprint + Space quick shoot/dash + Q switch + Esc pause)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === "Escape" && phaseRef.current === "PLAYING") {
        setPaused((p) => !p);
        return;
      }
      if (phaseRef.current !== "PLAYING" || pausedRef.current) return;

      simRef.current.keys.add(e.code);

      if (e.code === "Space") {
        e.preventDefault();
        const sim = simRef.current;
        const ctrl = sim.players.find((p) => p.id === sim.controlledId);
        if (!ctrl) return;
        if (sim.ball.ownerId === ctrl.id) {
          const tx = ctrl.x + Math.cos(ctrl.facing) * 160;
          const ty = ctrl.y + Math.sin(ctrl.facing) * 160;
          shootBall(sim, ctrl, tx, ty, 0.72, () => audioRef.current.kick(mutedRef.current));
        } else {
          // Lunge / tackle toward ball
          const dx = sim.ball.x - ctrl.x;
          const dy = sim.ball.y - ctrl.y;
          const d = Math.hypot(dx, dy) || 1;
          ctrl.vx = (dx / d) * CONFIG.PLAYER_SPEED * 1.9;
          ctrl.vy = (dy / d) * CONFIG.PLAYER_SPEED * 1.9;
          ctrl.dashTimer = 0.22;
        }
      } else if (e.code === "KeyQ") {
        const sim = simRef.current;
        const homeOut = sim.players
          .filter((p) => p.side === "home" && p.id !== sim.controlledId)
          .sort(
            (a, b) =>
              Math.hypot(a.x - sim.ball.x, a.y - sim.ball.y) -
              Math.hypot(b.x - sim.ball.x, b.y - sim.ball.y)
          )[0];
        if (homeOut) sim.controlledId = homeOut.id;
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      simRef.current.keys.delete(e.code);
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, []);

  // Main 60fps Game Loop
  useEffect(() => {
    if (phase !== "PLAYING") return;
    let rafId = 0;
    let last = performance.now();
    let hudSync = 0;

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const sim = simRef.current;

      if (!pausedRef.current) {
        stepPhysics(
          sim,
          dt,
          diffRef.current,
          {
            kick: () => audioRef.current.kick(mutedRef.current),
            cheer: () => audioRef.current.cheer(mutedRef.current),
            whistle: () => audioRef.current.whistle(mutedRef.current, true),
          },
          () => setPhase("HALFTIME"),
          () => {
            setPhase("FULLTIME");
            if (tournament) {
              const winner: "home" | "away" = sim.homeScore >= sim.awayScore ? "home" : "away";
              advanceTournament(winner);
            }
          }
        );
      }

      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext("2d");
        if (ctx) renderMatchFrame(ctx, sim, homeTeam, awayTeam);
      }

      hudSync += dt;
      if (hudSync >= 0.1) {
        hudSync = 0;
        setHud({
          homeScore: sim.homeScore,
          awayScore: sim.awayScore,
          timeRemaining: sim.timeRemaining,
          goalSide: sim.goalBannerTimer > 0 ? sim.goalScorerSide : null,
          bannerMsg: CONFIG.BANNER_MESSAGES[sim.bannerIndex] ?? CONFIG.BANNER_MESSAGES[0],
        });
      }

      rafId = requestAnimationFrame(frame);
    };
    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [advanceTournament, awayTeam, homeTeam, phase, tournament]);

  // Input Coordinate Mapping & Effortless Drag-to-Shoot / Click-to-Switch
  const toPitchCoords = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const px = ((clientX - rect.left) / rect.width) * CONFIG.PITCH_WIDTH;
    const py = ((clientY - rect.top) / rect.height) * CONFIG.PITCH_HEIGHT;
    return unprojectPoint(px, py);
  };

  const handlePointerDown = (clientX: number, clientY: number) => {
    if (paused || phase !== "PLAYING") return;
    const { x, y } = toPitchCoords(clientX, clientY);
    const sim = simRef.current;
    const controlled = sim.players.find((p) => p.id === sim.controlledId);

    // Click on another teammate to switch control when off the ball
    const clickedMate = sim.players.find(
      (p) => p.side === "home" && p.id !== sim.controlledId && Math.hypot(x - p.x, y - p.y) < 34
    );
    if (clickedMate && (!controlled || sim.ball.ownerId !== controlled.id)) {
      sim.controlledId = clickedMate.id;
      return;
    }

    // If controlled player has the ball, clicking anywhere on the pitch starts aiming
    if (controlled && sim.ball.ownerId === controlled.id) {
      sim.aim = { active: true, playerId: controlled.id, targetX: x, targetY: y };
    }
  };

  const handlePointerMove = (clientX: number, clientY: number) => {
    const sim = simRef.current;
    if (!sim.aim.active) return;
    const { x, y } = toPitchCoords(clientX, clientY);
    sim.aim.targetX = x;
    sim.aim.targetY = y;
  };

  const handlePointerUp = () => {
    const sim = simRef.current;
    if (!sim.aim.active) return;
    const shooter = sim.players.find((p) => p.id === sim.aim.playerId);
    const { targetX, targetY } = sim.aim;
    sim.aim = { active: false, playerId: null, targetX: 0, targetY: 0 };
    if (shooter && sim.ball.ownerId === shooter.id) {
      const len = Math.hypot(targetX - shooter.x, targetY - shooter.y);
      if (len > 8) {
        const power = Math.min(1, len / CONFIG.MAX_AIM_LENGTH);
        shootBall(sim, shooter, targetX, targetY, power, () =>
          audioRef.current.kick(mutedRef.current)
        );
      }
    }
  };

  const headingFont = { fontFamily: "'Oswald', sans-serif" };

  // ============================================================================
  // TEAM SELECTION SCREEN
  // ============================================================================
  if (phase === "SELECT") {
    return (
      <div className="flex min-h-[100dvh] flex-col bg-[#062412] text-white p-4 sm:p-6">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-emerald-800/70 pb-3">
            <div>
              <h1 className="text-3xl font-bold tracking-wide uppercase" style={headingFont}>
                World Soccer 5v5
              </h1>
              <p className="text-xs text-emerald-200/80">
                Select Home & Opponent national teams, Quick Match, or an 8-Team Knockout Tournament.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {(["easy", "medium", "hard"] as Difficulty[]).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDifficulty(d)}
                  className={`rounded-md px-3 py-1.5 text-xs font-bold uppercase ${
                    difficulty === d ? "bg-yellow-400 text-black" : "bg-emerald-950 text-emerald-200"
                  }`}
                >
                  {d}
                </button>
              ))}
              <button
                type="button"
                onClick={() => void leaveRoom()}
                className="ml-2 flex items-center gap-1 rounded-md border border-emerald-700 px-3 py-1.5 text-xs hover:bg-emerald-900"
              >
                <LogOut className="h-3.5 w-3.5" /> Exit
              </button>
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-xl border border-emerald-800/80 bg-emerald-950/60 p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-sm font-bold uppercase text-teal-300" style={headingFont}>
                  Home Team (Left): {homeTeam.name}
                </span>
                <FlagPill team={homeTeam} size={24} />
              </div>
              <div className="grid max-h-[300px] grid-cols-3 gap-1.5 overflow-y-auto sm:grid-cols-4">
                {TEAM_LIST.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setHomeId(t.id)}
                    className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 text-left text-xs ${
                      homeId === t.id
                        ? "border-teal-400 bg-teal-500/20 font-bold"
                        : "border-emerald-800/50 bg-black/25 hover:border-emerald-500"
                    }`}
                  >
                    <FlagPill team={t} size={18} />
                    <span className="truncate">{t.name}</span>
                    <span className="ml-auto h-3 w-3 shrink-0 rounded-sm" style={{ backgroundColor: t.primary }} />
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-emerald-800/80 bg-emerald-950/60 p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-sm font-bold uppercase text-yellow-300" style={headingFont}>
                  Opponent (Right): {awayTeam.name}
                </span>
                <FlagPill team={awayTeam} size={24} />
              </div>
              <div className="grid max-h-[300px] grid-cols-3 gap-1.5 overflow-y-auto sm:grid-cols-4">
                {TEAM_LIST.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setAwayId(t.id)}
                    className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 text-left text-xs ${
                      awayId === t.id
                        ? "border-yellow-400 bg-yellow-500/20 font-bold"
                        : "border-emerald-800/50 bg-black/25 hover:border-emerald-500"
                    }`}
                  >
                    <FlagPill team={t} size={18} />
                    <span className="truncate">{t.name}</span>
                    <span className="ml-auto h-3 w-3 shrink-0 rounded-sm" style={{ backgroundColor: t.primary }} />
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => startMatch(homeId, awayId, null)}
              className="rounded-xl bg-gradient-to-r from-lime-400 to-yellow-400 px-8 py-3 text-lg font-bold text-black shadow-lg hover:brightness-105"
              style={headingFont}
            >
              KICK OFF MATCH
            </button>
            <button
              type="button"
              onClick={startQuickMatch}
              className="flex items-center gap-2 rounded-xl border border-teal-400/60 bg-teal-950/60 px-5 py-3 text-base font-bold text-teal-200 hover:bg-teal-900/60"
              style={headingFont}
            >
              <Shuffle className="h-4 w-4" /> QUICK MATCH
            </button>
            <button
              type="button"
              onClick={startTournament}
              className="flex items-center gap-2 rounded-xl border border-yellow-400/60 bg-yellow-950/40 px-5 py-3 text-base font-bold text-yellow-200 hover:bg-yellow-900/40"
              style={headingFont}
            >
              <Trophy className="h-4 w-4" /> 8-TEAM TOURNAMENT
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ============================================================================
  // MATCH VIEW + TOP BANNER + OVERLAYS
  // ============================================================================
  return (
    <div className="relative flex h-[100dvh] w-full flex-col overflow-hidden bg-[#051b0e] text-white select-none">
      {/* Top Jungle-Gradient Banner Strip */}
      <header
        className="flex h-12 shrink-0 items-center justify-between px-3 sm:px-5 border-b border-emerald-700/60"
        style={{
          background:
            "linear-gradient(90deg, #062814 0%, #14532d 42%, #3f6212 72%, #064e3b 100%)",
          ...headingFont,
        }}
      >
        <div className="flex items-center gap-2 sm:gap-3 text-lg sm:text-2xl font-bold tracking-wide">
          <FlagPill team={homeTeam} size={22} />
          <span>
            {homeTeam.name} {hud.homeScore} - {hud.awayScore} {awayTeam.name}
          </span>
          <FlagPill team={awayTeam} size={22} />
        </div>

        <div className="rounded bg-black/45 px-3 py-0.5 text-xl sm:text-2xl font-bold tracking-wider">
          {formatTimer(hud.timeRemaining)}
        </div>

        <div className="flex items-center gap-3">
          <span className="hidden md:inline text-sm font-semibold tracking-wide text-emerald-100/90">
            {hud.bannerMsg}
          </span>
          <button
            type="button"
            onClick={() => setPaused(true)}
            className="rounded-md bg-black/35 p-1.5 hover:bg-black/55"
            aria-label="Pause and Game Controls"
          >
            <Menu className="h-6 w-6" />
          </button>
        </div>
      </header>

      {/* Responsive 3/4 Pitch Canvas */}
      <div className="relative flex flex-1 items-center justify-center overflow-hidden p-1">
        <canvas
          ref={canvasRef}
          width={CONFIG.PITCH_WIDTH}
          height={CONFIG.PITCH_HEIGHT}
          onMouseDown={(e) => handlePointerDown(e.clientX, e.clientY)}
          onMouseMove={(e) => handlePointerMove(e.clientX, e.clientY)}
          onMouseUp={handlePointerUp}
          onTouchStart={(e) => {
            const t = e.touches[0];
            if (t) handlePointerDown(t.clientX, t.clientY);
          }}
          onTouchMove={(e) => {
            const t = e.touches[0];
            if (t) handlePointerMove(t.clientX, t.clientY);
          }}
          onTouchEnd={handlePointerUp}
          className="max-h-full max-w-full aspect-[1120/660] cursor-crosshair touch-none rounded-lg shadow-2xl"
        />

        {/* Mobile Touch Joystick (bottom-left) */}
        {isTouchDevice && (
          <div
            onTouchStart={(e) => {
              const t = e.changedTouches[0];
              if (!t || joystickTouchIdRef.current !== null) return;
              joystickTouchIdRef.current = t.identifier;
              joystickOriginRef.current = { x: t.clientX, y: t.clientY };
              setJoystickUI({ active: true, bx: t.clientX, by: t.clientY, kx: t.clientX, ky: t.clientY });
            }}
            onTouchMove={(e) => {
              for (let i = 0; i < e.changedTouches.length; i++) {
                const t = e.changedTouches[i];
                if (t && t.identifier === joystickTouchIdRef.current) {
                  const dx = t.clientX - joystickOriginRef.current.x;
                  const dy = t.clientY - joystickOriginRef.current.y;
                  const dist = Math.hypot(dx, dy);
                  const maxR = 40;
                  const clamp = Math.min(maxR, dist);
                  const a = Math.atan2(dy, dx);
                  simRef.current.touchMove =
                    dist < 5 ? { x: 0, y: 0 } : { x: Math.cos(a) * (clamp / maxR), y: Math.sin(a) * (clamp / maxR) };
                  setJoystickUI({
                    active: true,
                    bx: joystickOriginRef.current.x,
                    by: joystickOriginRef.current.y,
                    kx: joystickOriginRef.current.x + Math.cos(a) * clamp,
                    ky: joystickOriginRef.current.y + Math.sin(a) * clamp,
                  });
                }
              }
            }}
            onTouchEnd={() => {
              joystickTouchIdRef.current = null;
              simRef.current.touchMove = { x: 0, y: 0 };
              setJoystickUI((s) => ({ ...s, active: false }));
            }}
            className="absolute bottom-3 left-3 h-24 w-24 rounded-full border-2 border-dashed border-white/35 bg-black/25 flex items-center justify-center text-[10px] text-white/70 touch-none"
          >
            {joystickUI.active ? (
              <>
                <div
                  className="fixed h-20 w-20 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white/50 bg-black/30 pointer-events-none"
                  style={{ left: joystickUI.bx, top: joystickUI.by }}
                />
                <div
                  className="fixed h-9 w-9 -translate-x-1/2 -translate-y-1/2 rounded-full bg-teal-400/90 pointer-events-none"
                  style={{ left: joystickUI.kx, top: joystickUI.ky }}
                />
              </>
            ) : (
              "MOVE"
            )}
          </div>
        )}

        {/* Sound Toggle in Bottom Right */}
        <button
          type="button"
          onClick={() => setMuted((m) => !m)}
          className="absolute bottom-3 right-3 rounded-lg bg-black/55 p-2.5 text-white hover:bg-black/75"
          aria-label="Toggle Sound"
        >
          {muted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
        </button>

        {/* GOAL! Celebration Banner */}
        {hud.goalSide && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div
              className="animate-bounce rounded-2xl border-4 border-yellow-300 bg-emerald-950/90 px-10 py-5 text-center shadow-2xl"
              style={headingFont}
            >
              <div className="text-5xl font-bold tracking-wider text-yellow-300">GOAL!</div>
              <div className="mt-1 text-lg text-white">
                {hud.goalSide === "home" ? homeTeam.name : awayTeam.name} scores!
              </div>
            </div>
          </div>
        )}
      </div>

      {/* PAUSE & GAME CONTROLS OVERLAY */}
      {paused && (
        <div
          className="fixed inset-0 z-40 flex flex-col items-center justify-center gap-6 px-6 text-white"
          style={{
            background: "radial-gradient(circle at 20% 70%, #0d4a22 0%, #020b05 78%)",
          }}
        >
          <h2 className="text-4xl font-bold tracking-wide" style={headingFont}>
            Game Controls
          </h2>

          <div className="grid max-w-4xl items-center gap-6 md:grid-cols-2">
            <div className="space-y-3 text-xl sm:text-2xl font-bold" style={headingFont}>
              <p>Click and hold mouse down to drag to direct your player...</p>
              <p className="text-sm font-sans font-normal text-emerald-200/80">
                Move with <strong>WASD</strong> / <strong>Arrow Keys</strong> (hold <strong>Shift</strong> to sprint). Press <strong>Space</strong> to quick-shoot or tackle, <strong>Q</strong> or click a teammate to switch.
              </p>
            </div>

            <div className="flex flex-col items-center gap-2">
              <svg
                viewBox="0 0 360 190"
                className="w-full max-w-sm rounded-2xl border border-emerald-700/60 bg-[#2a732a] shadow-2xl"
              >
                <rect x="0" y="0" width="90" height="190" fill="#236423" />
                <rect x="180" y="0" width="90" height="190" fill="#236423" />
                <rect x="195" y="20" width="145" height="150" fill="none" stroke="rgba(255,255,255,0.7)" strokeWidth="2" />
                <rect x="335" y="55" width="20" height="80" fill="rgba(255,255,255,0.18)" stroke="#fff" strokeWidth="2" />
                <polygon points="75,140 80,128 85,140 97,138 87,147 91,158 80,150 69,158 73,147 63,138" fill="#14b8a6" />
                <line x1="80" y1="142" x2="235" y2="95" stroke="#14b8a6" strokeWidth="3.5" />
                <path d="M210 62 L232 84 M232 84 L220 84 M232 84 L232 72" stroke="#22c55e" strokeWidth="4" fill="none" />
                <circle cx="80" cy="130" r="9" fill="#1d4ed8" stroke="#fff" strokeWidth="1.5" />
                <circle cx="96" cy="137" r="4.5" fill="#fff" stroke="#111" />
              </svg>
              <span className="text-xl font-bold" style={headingFont}>
                ...then release mouse to shoot!
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => setPaused(false)}
              className="rounded-xl border-2 border-lime-400 bg-gradient-to-r from-lime-400 via-yellow-400 to-yellow-300 px-10 py-3 text-2xl font-bold text-black shadow-lg hover:brightness-105"
              style={headingFont}
            >
              RESUME GAME
            </button>
            <button
              type="button"
              onClick={() => {
                setPaused(false);
                setPhase("SELECT");
              }}
              className="rounded-xl border border-emerald-600 px-5 py-3 text-base font-bold text-emerald-100 hover:bg-emerald-900/50"
              style={headingFont}
            >
              CHANGE TEAMS
            </button>
          </div>
        </div>
      )}

      {/* HALF-TIME OVERLAY */}
      {phase === "HALFTIME" && (
        <div className="fixed inset-0 z-40 flex flex-col items-center justify-center gap-4 bg-black/80 px-6 text-center">
          <h2 className="text-4xl font-bold text-yellow-300" style={headingFont}>
            HALF-TIME
          </h2>
          <p className="text-2xl font-bold" style={headingFont}>
            {homeTeam.name} {hud.homeScore} - {hud.awayScore} {awayTeam.name}
          </p>
          <button
            type="button"
            onClick={() => {
              resetKickoff(simRef.current);
              setPhase("PLAYING");
              audioRef.current.whistle(muted, false);
            }}
            className="rounded-xl bg-gradient-to-r from-lime-400 to-yellow-400 px-8 py-3 text-xl font-bold text-black"
            style={headingFont}
          >
            START SECOND HALF
          </button>
        </div>
      )}

      {/* FULL-TIME & TOURNAMENT BRACKET OVERLAY */}
      {phase === "FULLTIME" && (
        <div className="fixed inset-0 z-40 flex flex-col items-center justify-center gap-5 bg-black/85 px-6 text-center">
          <h2 className="text-4xl font-bold text-yellow-300" style={headingFont}>
            FULL-TIME
          </h2>
          <p className="text-3xl font-bold" style={headingFont}>
            {homeTeam.name} {hud.homeScore} - {hud.awayScore} {awayTeam.name}
          </p>

          {tournament && (
            <div className="w-full max-w-lg rounded-xl border border-emerald-700 bg-emerald-950/80 p-4 text-sm">
              <div className="mb-2 font-bold uppercase text-yellow-300" style={headingFont}>
                {tournament.champion
                  ? `Tournament Champion: ${TEAMS[tournament.champion]?.name}`
                  : tournament.userEliminated
                    ? "Eliminated from Tournament"
                    : tournament.round === 1
                      ? "Qualified for Semi-Finals!"
                      : "Qualified for the Final!"}
              </div>
              {!tournament.champion && !tournament.userEliminated && (
                <button
                  type="button"
                  onClick={() => {
                    const pair =
                      tournament.round === 1 ? tournament.semiFinals[0]! : tournament.finalMatch;
                    if (pair[0] && pair[1]) startMatch(pair[0], pair[1], tournament);
                  }}
                  className="mt-2 rounded-lg bg-teal-400 px-5 py-2 font-bold text-black"
                  style={headingFont}
                >
                  PLAY NEXT ROUND
                </button>
              )}
            </div>
          )}

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => startMatch(homeId, awayId, null)}
              className="rounded-xl bg-gradient-to-r from-lime-400 to-yellow-400 px-7 py-2.5 text-xl font-bold text-black"
              style={headingFont}
            >
              Play Again
            </button>
            <button
              type="button"
              onClick={() => {
                setTournament(null);
                setPhase("SELECT");
              }}
              className="rounded-xl border border-emerald-500 px-6 py-2.5 text-xl font-bold text-white hover:bg-emerald-900"
              style={headingFont}
            >
              Change Teams
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
