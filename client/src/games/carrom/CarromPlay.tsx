import { useEffect, useRef, useState } from "react";
import type { GamePlayProps } from "../../registry/GameRegistry";
import { useSocket } from "../../context/SocketContext";

type Difficulty = "easy" | "medium" | "hard";
type CoinColor = "white" | "black";
type PieceType = "white" | "black" | "queen" | "striker";
type PlayerMode = 1 | 2 | 3 | 4;
type SeatSide = "bottom" | "top" | "left" | "right";

interface Piece {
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

interface PocketingAnim {
  type: PieceType;
  x: number;
  y: number;
  tx: number;
  ty: number;
  r: number;
  t: number;
}

const LOGICAL_SIZE = 1000;
const COIN_RADIUS = 22;
const STRIKER_RADIUS = 28;
const POCKET_RADIUS = 43;
const BASELINE_MIN = 175;
const BASELINE_MAX = 825;
const BASELINE_OFFSET = 158;
const MAX_PULL = 220;
const MAX_LAUNCH_SPEED = 2650;
const LINEAR_FRICTION_COIN = 1.12;
const LINEAR_FRICTION_STRIKER = 0.88;
const STOP_SPEED = 6;
const FIXED_DT = 1 / 120;
const POCKETS = [
  { x: 56, y: 56 },
  { x: 944, y: 56 },
  { x: 56, y: 944 },
  { x: 944, y: 944 },
];

const SEAT_SIDES_BY_MODE: Record<PlayerMode, SeatSide[]> = {
  1: ["bottom", "top"],
  2: ["bottom", "top"],
  3: ["bottom", "left", "top"],
  4: ["bottom", "left", "top", "right"],
};

export function CarromPlay({ room }: GamePlayProps) {
  const { leaveRoom } = useSocket();
  const initialView = (room.gameView ?? {}) as Partial<{
    difficulty: Difficulty;
    humanColor: CoinColor;
  }>;

  const [uiScreen, setUiScreen] = useState<"START" | "PLAYING" | "PAUSED" | "HOW">("START");
  const [playerMode, setPlayerMode] = useState<PlayerMode>(1);
  const [difficulty, setDifficulty] = useState<Difficulty>(initialView.difficulty ?? "medium");
  const [humanColor, setHumanColor] = useState<CoinColor>(initialView.humanColor ?? "white");

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const diagramRef = useRef<HTMLCanvasElement | null>(null);

  const stateRef = useRef({
    screen: "START" as "START" | "PLAYING" | "PAUSED" | "GAMEOVER",
    playerMode: 1 as PlayerMode,
    difficulty: (initialView.difficulty ?? "medium") as Difficulty,
    humanColor: (initialView.humanColor ?? "white") as CoinColor,
    activeSeatIdx: 0,
    phase: "AIM" as "AIM" | "SIMULATING" | "AI_THINK" | "AI_SLIDE",
    pot: 50,
    scores: [0, 0, 0, 0],
    queens: [false, false, false, false],
    pieces: [] as Piece[],
    pocketing: [] as PocketingAnim[],
    shotPocketedOwn: 0,
    shotPocketedOpp: 0,
    shotPocketedAny: 0,
    shotPocketedQueen: false,
    shotStrikerFoul: false,
    firstShotDone: false,
    instructionAlpha: 1,
    handHintVisible: true,
    handTime: 0,
    bannerText: "",
    bannerColor: "#ff3b30",
    bannerTimer: 0,
    muted: false,
    aiTimer: 0,
    aiTargetX: 500,
    aiShot: { angle: Math.PI / 2, power: 0.6 },
    pairSoundTime: new Map<string, number>(),
    lastWallSoundAt: 0,
  });

  stateRef.current.playerMode = playerMode;
  stateRef.current.difficulty = difficulty;
  stateRef.current.humanColor = humanColor;

  const layoutRef = useRef({
    width: 390,
    height: 844,
    dpr: 1,
    boardX: 0,
    boardY: 0,
    boardSize: 358,
    frameThick: 18,
    scale: 0.358,
    soundBtn: { x: 0, y: 0, r: 20 },
    pauseBtn: { x: 0, y: 0, w: 44, h: 44 },
    trayRect: { x: 0, y: 0, w: 0, h: 64 },
  });

  const inputRef = useRef({
    activePointerId: null as number | null,
    mode: null as "aim" | "slide" | null,
    startX: 0,
    startY: 0,
    currX: 0,
    currY: 0,
  });

  const audioCtxRef = useRef<AudioContext | null>(null);
  const noiseBufferRef = useRef<AudioBuffer | null>(null);

  // Realistic multi-layered wooden strike & clack synthesis
  const playSound = (kind: "launch" | "click" | "wall" | "pocket" | "foul", intensity = 1) => {
    if (stateRef.current.muted) return;
    if (!audioCtxRef.current && typeof window !== "undefined") {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AC) audioCtxRef.current = new AC();
    }
    const c = audioCtxRef.current;
    if (!c) return;
    if (c.state === "suspended") void c.resume();
    if (!noiseBufferRef.current) {
      const buf = c.createBuffer(1, Math.floor(c.sampleRate * 0.08), c.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) {
        d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (c.sampleRate * 0.012));
      }
      noiseBufferRef.current = buf;
    }

    const now = c.currentTime;
    if (kind === "launch") {
      // Crisp finger-flick snap + woody slide
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(340, now);
      osc.frequency.exponentialRampToValueAtTime(95, now + 0.07);
      g.gain.setValueAtTime(0.32, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      osc.connect(g).connect(c.destination);
      osc.start(now);
      osc.stop(now + 0.08);

      const src = c.createBufferSource();
      src.buffer = noiseBufferRef.current;
      const bp = c.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = 1800;
      bp.Q.value = 1.6;
      const ng = c.createGain();
      ng.gain.setValueAtTime(0.18, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
      src.connect(bp).connect(ng).connect(c.destination);
      src.start(now);
    } else if (kind === "click") {
      // Authentic wooden carrom coin clack
      const vol = Math.min(0.45, 0.14 * intensity);
      const osc1 = c.createOscillator();
      const g1 = c.createGain();
      osc1.type = "sine";
      osc1.frequency.setValueAtTime(1450 + Math.random() * 260, now);
      osc1.frequency.exponentialRampToValueAtTime(480, now + 0.028);
      g1.gain.setValueAtTime(vol, now);
      g1.gain.exponentialRampToValueAtTime(0.001, now + 0.03);
      osc1.connect(g1).connect(c.destination);
      osc1.start(now);
      osc1.stop(now + 0.03);

      const src = c.createBufferSource();
      src.buffer = noiseBufferRef.current;
      const bp = c.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = 2600;
      bp.Q.value = 2.4;
      const ng = c.createGain();
      ng.gain.setValueAtTime(vol * 0.85, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.025);
      src.connect(bp).connect(ng).connect(c.destination);
      src.start(now);
    } else if (kind === "wall") {
      // Low walnut rail thud
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(240, now);
      osc.frequency.exponentialRampToValueAtTime(85, now + 0.045);
      g.gain.setValueAtTime(Math.min(0.25, 0.09 * intensity), now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
      osc.connect(g).connect(c.destination);
      osc.start(now);
      osc.stop(now + 0.05);
    } else if (kind === "pocket") {
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(210, now);
      osc.frequency.exponentialRampToValueAtTime(75, now + 0.16);
      g.gain.setValueAtTime(0.3, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
      osc.connect(g).connect(c.destination);
      osc.start(now);
      osc.stop(now + 0.17);
    } else {
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(175, now);
      osc.frequency.linearRampToValueAtTime(115, now + 0.24);
      g.gain.setValueAtTime(0.16, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
      osc.connect(g).connect(c.destination);
      osc.start(now);
      osc.stop(now + 0.25);
    }
  };

  function getActiveSide(): SeatSide {
    const seats = SEAT_SIDES_BY_MODE[stateRef.current.playerMode];
    return seats[stateRef.current.activeSeatIdx % seats.length] ?? "bottom";
  }

  function isAiTurn(): boolean {
    return stateRef.current.playerMode === 1 && stateRef.current.activeSeatIdx === 1;
  }

  function getSeatColor(seatIdx: number): CoinColor {
    const s = stateRef.current;
    if (s.playerMode <= 2) {
      return seatIdx === 0 ? s.humanColor : s.humanColor === "white" ? "black" : "white";
    }
    if (s.playerMode === 4) {
      // Partners: 0 & 2 (bottom & top) vs 1 & 3 (left & right)
      const isTeamA = seatIdx === 0 || seatIdx === 2;
      return isTeamA ? s.humanColor : s.humanColor === "white" ? "black" : "white";
    }
    return s.humanColor;
  }

  function setupPieces(): Piece[] {
    const pieces: Piece[] = [];
    let id = 1;
    // Queen at center
    pieces.push({ id: id++, type: "queen", x: 500, y: 500, vx: 0, vy: 0, r: COIN_RADIUS, mass: 1, alive: true });
    // Inner ring of 6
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
    // Outer ring of 12 (classic hexagonal Y-star cluster)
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

  function startNewMatch() {
    const s = stateRef.current;
    s.activeSeatIdx = 0;
    s.phase = "AIM";
    s.pot = 50;
    s.scores = [0, 0, 0, 0];
    s.queens = [false, false, false, false];
    s.pieces = setupPieces();
    s.pocketing = [];
    s.shotPocketedOwn = 0;
    s.shotPocketedOpp = 0;
    s.shotPocketedAny = 0;
    s.shotPocketedQueen = false;
    s.shotStrikerFoul = false;
    s.firstShotDone = false;
    s.instructionAlpha = 1;
    s.handHintVisible = true;
    s.bannerText = "";
    s.bannerTimer = 0;
    s.screen = "PLAYING";
    setUiScreen("PLAYING");
  }

  useEffect(() => {
    const id = "ctp-oswald-font";
    if (!document.getElementById(id)) {
      const link = document.createElement("link");
      link.id = id;
      link.rel = "stylesheet";
      link.href = "https://fonts.googleapis.com/css2?family=Oswald:wght@500;600;700&display=swap";
      document.head.appendChild(link);
    }
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Felt texture
    const feltCanvas = document.createElement("canvas");
    feltCanvas.width = 128;
    feltCanvas.height = 128;
    const fctx = feltCanvas.getContext("2d")!;
    const fImg = fctx.createImageData(128, 128);
    for (let i = 0; i < fImg.data.length; i += 4) {
      const n = (Math.random() - 0.5) * 16;
      fImg.data[i] = Math.max(0, Math.min(255, 14 + n));
      fImg.data[i + 1] = Math.max(0, Math.min(255, 56 + n));
      fImg.data[i + 2] = Math.max(0, Math.min(255, 33 + n));
      fImg.data[i + 3] = 255;
    }
    fctx.putImageData(fImg, 0, 0);

    // Realistic warm birch/maple wood playing surface
    const woodCanvas = document.createElement("canvas");
    woodCanvas.width = 512;
    woodCanvas.height = 512;
    const wctx = woodCanvas.getContext("2d")!;
    const wg = wctx.createRadialGradient(256, 256, 40, 256, 256, 365);
    wg.addColorStop(0, "#e5bc8d");
    wg.addColorStop(0.65, "#d4a16e");
    wg.addColorStop(1, "#b47d49");
    wctx.fillStyle = wg;
    wctx.fillRect(0, 0, 512, 512);
    wctx.strokeStyle = "rgba(102, 55, 20, 0.065)";
    wctx.lineWidth = 1.6;
    for (let i = -512; i < 1024; i += 7) {
      wctx.beginPath();
      wctx.moveTo(i, 0);
      wctx.bezierCurveTo(i + 90, 170, i + 210, 340, i + 360, 512);
      wctx.stroke();
    }

    const computeLayout = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const portraitW = Math.min(vw, 460);
      const topReserve = 60 + 116;
      const bottomReserve = 90;
      const totalBoardOuter = Math.min(portraitW * 0.93, Math.max(220, vh - topReserve - bottomReserve));
      const frameThick = Math.round(totalBoardOuter * 0.052);
      const innerBoard = totalBoardOuter - frameThick * 2;
      const L = layoutRef.current;
      L.width = portraitW;
      L.height = vh;
      L.dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.style.width = `${portraitW}px`;
      canvas.style.height = `${vh}px`;
      canvas.width = Math.floor(portraitW * L.dpr);
      canvas.height = Math.floor(vh * L.dpr);

      const contentHeight = topReserve + totalBoardOuter + 86;
      const topOffset = Math.max(0, (vh - contentHeight) * 0.35);
      L.frameThick = frameThick;
      L.boardSize = innerBoard;
      L.scale = innerBoard / LOGICAL_SIZE;
      L.boardX = (portraitW - innerBoard) / 2;
      L.boardY = topOffset + topReserve + frameThick;
      L.pauseBtn = { x: portraitW - 50, y: topOffset + 10, w: 44, h: 44 };
      L.soundBtn = {
        x: L.boardX + innerBoard + frameThick - 18,
        y: L.boardY + innerBoard + frameThick - 18,
        r: 20,
      };
      L.trayRect = {
        x: (portraitW - totalBoardOuter * 0.68) / 2,
        y: L.boardY + innerBoard + frameThick + 12,
        w: totalBoardOuter * 0.68,
        h: 60,
      };
    };

    const getStriker = () => stateRef.current.pieces.find((p) => p.type === "striker");

    const findNearestFreeSpot = (tx: number, ty: number, radius: number) => {
      const isFree = (x: number, y: number) => {
        if (x < radius + 10 || x > 1000 - radius - 10 || y < radius + 10 || y > 1000 - radius - 10)
          return false;
        for (const p of stateRef.current.pieces) {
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
    };

    const getBaselineAnchor = (side: SeatSide) => {
      if (side === "bottom") return { x: 500, y: 1000 - BASELINE_OFFSET };
      if (side === "top") return { x: 500, y: BASELINE_OFFSET };
      if (side === "left") return { x: BASELINE_OFFSET, y: 500 };
      return { x: 1000 - BASELINE_OFFSET, y: 500 };
    };

    const resetStrikerForTurn = () => {
      const side = getActiveSide();
      const anchor = getBaselineAnchor(side);
      const pos = findNearestFreeSpot(anchor.x, anchor.y, STRIKER_RADIUS);
      let sx = pos.x;
      let sy = pos.y;
      if (side === "bottom" || side === "top") {
        sx = Math.max(BASELINE_MIN, Math.min(BASELINE_MAX, sx));
        sy = anchor.y;
      } else {
        sx = anchor.x;
        sy = Math.max(BASELINE_MIN, Math.min(BASELINE_MAX, sy));
      }
      let striker = getStriker();
      if (!striker) {
        striker = { id: 99, type: "striker", x: sx, y: sy, vx: 0, vy: 0, r: STRIKER_RADIUS, mass: 2.2, alive: true };
        stateRef.current.pieces.push(striker);
      } else {
        striker.x = sx;
        striker.y = sy;
        striker.vx = 0;
        striker.vy = 0;
        striker.alive = true;
      }
    };

    const stepPhysicsSubstep = (dt: number) => {
      const s = stateRef.current;
      const alive = s.pieces.filter((p) => p.alive);
      for (const p of alive) {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        const lin = p.type === "striker" ? LINEAR_FRICTION_STRIKER : LINEAR_FRICTION_COIN;
        const damp = Math.max(0, 1 - lin * dt);
        p.vx *= damp;
        p.vy *= damp;
        if (Math.hypot(p.vx, p.vy) < STOP_SPEED) {
          p.vx = 0;
          p.vy = 0;
        }
      }
      const nowMs = performance.now();
      for (const p of alive) {
        let hitWall = false;
        const spd = Math.hypot(p.vx, p.vy);
        if (p.x - p.r < 0) { p.x = p.r; p.vx = Math.abs(p.vx) * 0.85; p.vy *= 0.97; hitWall = true; }
        else if (p.x + p.r > LOGICAL_SIZE) { p.x = LOGICAL_SIZE - p.r; p.vx = -Math.abs(p.vx) * 0.85; p.vy *= 0.97; hitWall = true; }
        if (p.y - p.r < 0) { p.y = p.r; p.vy = Math.abs(p.vy) * 0.85; p.vx *= 0.97; hitWall = true; }
        else if (p.y + p.r > LOGICAL_SIZE) { p.y = LOGICAL_SIZE - p.r; p.vy = -Math.abs(p.vy) * 0.85; p.vx *= 0.97; hitWall = true; }
        if (hitWall && spd > 180 && nowMs - s.lastWallSoundAt > 50) {
          s.lastWallSoundAt = nowMs;
          playSound("wall", Math.min(2.2, spd / 800));
        }
      }
      for (let i = 0; i < alive.length; i++) {
        for (let j = i + 1; j < alive.length; j++) {
          const p1 = alive[i]!;
          const p2 = alive[j]!;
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
              if (Math.abs(jImp) > 75) {
                const key = p1.id < p2.id ? `${p1.id}-${p2.id}` : `${p2.id}-${p1.id}`;
                const last = s.pairSoundTime.get(key) || 0;
                if (nowMs - last > 55) {
                  s.pairSoundTime.set(key, nowMs);
                  playSound("click", Math.min(2.8, Math.abs(jImp) / 420));
                }
              }
            }
          }
        }
      }
      const activeColor = getSeatColor(s.activeSeatIdx);
      for (const p of alive) {
        for (const pkt of POCKETS) {
          if (Math.hypot(p.x - pkt.x, p.y - pkt.y) <= POCKET_RADIUS) {
            p.alive = false;
            p.vx = 0;
            p.vy = 0;
            s.pocketing.push({ type: p.type, x: p.x, y: p.y, tx: pkt.x, ty: pkt.y, r: p.r, t: 0 });
            playSound("pocket");
            if (p.type === "striker") s.shotStrikerFoul = true;
            else if (p.type === "queen") s.shotPocketedQueen = true;
            else {
              s.shotPocketedAny += 1;
              if (p.type === activeColor) s.shotPocketedOwn += 1;
              else s.shotPocketedOpp += 1;
            }
            break;
          }
        }
      }
    };

    const evaluateShotAndAdvanceTurn = () => {
      const s = stateRef.current;
      const idx = s.activeSeatIdx;
      const activeColor = getSeatColor(idx);
      const isFfa3 = s.playerMode === 3;

      if (isFfa3) {
        s.scores[idx] += s.shotPocketedAny;
      } else {
        s.scores[idx] += s.shotPocketedOwn;
        if (s.playerMode <= 2) {
          const oppIdx = idx === 0 ? 1 : 0;
          s.scores[oppIdx] += s.shotPocketedOpp;
        }
      }

      const hasFoul = s.shotStrikerFoul || (!isFfa3 && s.shotPocketedOpp > 0);
      const validOwn = isFfa3 ? s.shotPocketedAny > 0 : s.shotPocketedOwn > 0;

      if (s.shotPocketedQueen) {
        if (validOwn && !s.shotStrikerFoul) {
          s.queens[idx] = true;
        } else {
          const spot = findNearestFreeSpot(500, 500, COIN_RADIUS);
          s.pieces.push({ id: Date.now() + Math.random(), type: "queen", x: spot.x, y: spot.y, vx: 0, vy: 0, r: COIN_RADIUS, mass: 1, alive: true });
        }
      }

      if (hasFoul) {
        playSound("foul");
        s.bannerText = "FOUL";
        s.bannerColor = "#ff3b30";
        s.bannerTimer = 1.2;
        if (s.scores[idx]! > 0) {
          s.scores[idx]! -= 1;
          const spot = findNearestFreeSpot(500, 500, COIN_RADIUS);
          s.pieces.push({ id: Date.now() + Math.random(), type: activeColor, x: spot.x, y: spot.y, vx: 0, vy: 0, r: COIN_RADIUS, mass: 1, alive: true });
        }
      }

      const whiteLeft = s.pieces.some((p) => p.alive && p.type === "white");
      const blackLeft = s.pieces.some((p) => p.alive && p.type === "black");
      if (!whiteLeft || !blackLeft) {
        s.screen = "GAMEOVER";
        const totals = s.scores.map((sc, i) => sc + (s.queens[i] ? 3 : 0));
        if (s.playerMode === 4) {
          const teamA = totals[0]! + totals[2]!;
          const teamB = totals[1]! + totals[3]!;
          s.bannerText = teamA >= teamB ? "TEAM 1 WINS" : "TEAM 2 WINS";
          s.bannerColor = "#ffd60a";
        } else {
          const best = Math.max(...totals);
          const winIdx = totals.indexOf(best);
          s.bannerText = s.playerMode === 1 ? (winIdx === 0 ? "YOU WIN" : "BOT WINS") : `PLAYER ${winIdx + 1} WINS`;
          s.bannerColor = winIdx === 0 ? "#ffd60a" : "#ff3b30";
        }
        return;
      }

      if (!(validOwn && !hasFoul)) {
        const count = SEAT_SIDES_BY_MODE[s.playerMode].length;
        s.activeSeatIdx = (s.activeSeatIdx + 1) % count;
      }
      s.shotPocketedOwn = 0;
      s.shotPocketedOpp = 0;
      s.shotPocketedAny = 0;
      s.shotPocketedQueen = false;
      s.shotStrikerFoul = false;
      resetStrikerForTurn();

      if (isAiTurn()) {
        s.phase = "AI_THINK";
        s.aiTimer = s.difficulty === "easy" ? 1.0 : s.difficulty === "medium" ? 0.7 : 0.45;
      } else {
        s.phase = "AIM";
      }
    };

    const rayBlocked = (x1: number, y1: number, x2: number, y2: number, ignoreId: number) => {
      const dx = x2 - x1; const dy = y2 - y1;
      const len = Math.hypot(dx, dy);
      if (len < 1) return false;
      const ux = dx / len; const uy = dy / len;
      for (const p of stateRef.current.pieces) {
        if (!p.alive || p.type === "striker" || p.id === ignoreId) continue;
        const px = p.x - x1; const py = p.y - y1;
        const proj = px * ux + py * uy;
        if (proj <= 0 || proj >= len) continue;
        if (Math.abs(px * uy - py * ux) < p.r + STRIKER_RADIUS - 4) return true;
      }
      return false;
    };

    const computeAIShot = () => {
      const s = stateRef.current;
      const aiColor = getSeatColor(1);
      const targets = s.pieces.filter((p) => p.alive && (p.type === aiColor || p.type === "queen"));
      const candidates: Array<{ sx: number; aimX: number; aimY: number; power: number; score: number }> = [];
      const diffFactor = s.difficulty === "hard" ? 1.35 : s.difficulty === "medium" ? 1.0 : 0.75;
      for (const coin of targets) {
        const val = coin.type === "queen" ? 3 : 1;
        for (const pkt of POCKETS) {
          const dx = pkt.x - coin.x; const dy = pkt.y - coin.y;
          const distToPkt = Math.hypot(dx, dy) || 1;
          const ux = dx / distToPkt; const uy = dy / distToPkt;
          const gx = coin.x - ux * (COIN_RADIUS + STRIKER_RADIUS);
          const gy = coin.y - uy * (COIN_RADIUS + STRIKER_RADIUS);
          if (gy < BASELINE_OFFSET + 20) continue;
          const sx = Math.max(BASELINE_MIN, Math.min(BASELINE_MAX, gx - (gy - BASELINE_OFFSET) * ux * 0.35));
          const blocked = rayBlocked(sx, BASELINE_OFFSET, gx, gy, coin.id);
          const pathDist = Math.hypot(gx - sx, gy - BASELINE_OFFSET) + distToPkt;
          const score = val * diffFactor - pathDist * 0.001 - (blocked ? 2.5 : 0) + 0.2;
          candidates.push({ sx, aimX: gx, aimY: gy, power: Math.min(0.95, Math.max(0.45, pathDist / 1100)), score });
        }
      }
      candidates.sort((a, b) => b.score - a.score);
      let chosen = candidates[0];
      if (!chosen || chosen.score < -0.5) {
        const cCoin = targets[0] ?? { x: 500, y: 500 };
        chosen = { sx: 500, aimX: cCoin.x, aimY: cCoin.y, power: 0.6, score: 0 };
      }
      const degErr = s.difficulty === "easy" ? 12 : s.difficulty === "medium" ? 5 : 1.5;
      const pwrErr = s.difficulty === "easy" ? 0.25 : s.difficulty === "medium" ? 0.12 : 0.04;
      const angle = Math.atan2(chosen.aimY - BASELINE_OFFSET, chosen.aimX - chosen.sx) + ((Math.random() * 2 - 1) * degErr * Math.PI) / 180;
      const power = Math.max(0.25, Math.min(1, chosen.power * (1 + (Math.random() * 2 - 1) * pwrErr)));
      s.aiTargetX = chosen.sx;
      s.aiShot = { angle, power };
    };

    const getAimData = () => {
      const striker = getStriker();
      const inp = inputRef.current;
      if (!striker || inp.mode !== "aim") return null;
      const dx = inp.startX - inp.currX;
      const dy = inp.startY - inp.currY;
      const rawDist = Math.hypot(dx, dy);
      const power = Math.min(MAX_PULL, rawDist) / MAX_PULL;
      if (rawDist < 1) return { power: 0, dirX: 0, dirY: -1 };
      let nx = dx / rawDist;
      let ny = dy / rawDist;
      const side = getActiveSide();
      // Clamp launch direction away from the active player's own rail
      if (side === "bottom" && ny > -0.18) { ny = -0.18; nx = Math.sign(nx || 1) * Math.sqrt(1 - ny * ny); }
      else if (side === "top" && ny < 0.18) { ny = 0.18; nx = Math.sign(nx || 1) * Math.sqrt(1 - ny * ny); }
      else if (side === "left" && nx < 0.18) { nx = 0.18; ny = Math.sign(ny || 1) * Math.sqrt(1 - nx * nx); }
      else if (side === "right" && nx > -0.18) { nx = -0.18; ny = Math.sign(ny || 1) * Math.sqrt(1 - nx * nx); }
      return { power, dirX: nx, dirY: ny };
    };

    // Realistic 3D-lathed carved wooden coin & striker rendering
    const drawRealisticPiece = (c: CanvasRenderingContext2D, x: number, y: number, r: number, type: PieceType, alpha = 1) => {
      c.save();
      c.globalAlpha = alpha;

      // Soft drop shadow
      c.fillStyle = "rgba(0, 0, 0, 0.36)";
      c.beginPath();
      c.arc(x + r * 0.14, y + r * 0.18, r * 1.02, 0, Math.PI * 2);
      c.fill();

      // Base body gradient
      c.beginPath();
      c.arc(x, y, r, 0, Math.PI * 2);
      if (type === "white") {
        const g = c.createRadialGradient(x - r * 0.28, y - r * 0.28, r * 0.1, x, y, r);
        g.addColorStop(0, "#fffdf5");
        g.addColorStop(0.7, "#efe3c8");
        g.addColorStop(1, "#cbb994");
        c.fillStyle = g;
        c.fill();
        c.lineWidth = Math.max(1.5, r * 0.08);
        c.strokeStyle = "#9c8763";
        c.stroke();
        // Concentric lathe grooves
        for (const scale of [0.76, 0.54, 0.3]) {
          c.beginPath();
          c.arc(x, y, r * scale, 0, Math.PI * 2);
          c.strokeStyle = "rgba(130, 105, 70, 0.35)";
          c.lineWidth = Math.max(1, r * 0.055);
          c.stroke();
        }
      } else if (type === "black") {
        const g = c.createRadialGradient(x - r * 0.28, y - r * 0.28, r * 0.1, x, y, r);
        g.addColorStop(0, "#4a4e54");
        g.addColorStop(0.55, "#1f2226");
        g.addColorStop(1, "#0d0e10");
        c.fillStyle = g;
        c.fill();
        c.lineWidth = Math.max(1.5, r * 0.08);
        c.strokeStyle = "#08090a";
        c.stroke();
        for (const scale of [0.76, 0.54, 0.3]) {
          c.beginPath();
          c.arc(x, y, r * scale, 0, Math.PI * 2);
          c.strokeStyle = "rgba(255, 255, 255, 0.16)";
          c.lineWidth = Math.max(1, r * 0.055);
          c.stroke();
        }
      } else if (type === "queen") {
        const g = c.createRadialGradient(x - r * 0.28, y - r * 0.28, r * 0.1, x, y, r);
        g.addColorStop(0, "#ff5c6c");
        g.addColorStop(0.65, "#c91d2e");
        g.addColorStop(1, "#7d0b17");
        c.fillStyle = g;
        c.fill();
        c.lineWidth = Math.max(1.5, r * 0.08);
        c.strokeStyle = "#5c0610";
        c.stroke();
        for (const scale of [0.74, 0.48, 0.25]) {
          c.beginPath();
          c.arc(x, y, r * scale, 0, Math.PI * 2);
          c.strokeStyle = "rgba(255, 215, 160, 0.4)";
          c.lineWidth = Math.max(1, r * 0.055);
          c.stroke();
        }
      } else {
        // Tournament acrylic/ivory striker
        const g = c.createRadialGradient(x - r * 0.25, y - r * 0.25, r * 0.1, x, y, r);
        g.addColorStop(0, "#ffffff");
        g.addColorStop(0.68, "#f3d882");
        g.addColorStop(1, "#b88228");
        c.fillStyle = g;
        c.fill();
        c.lineWidth = 2.6;
        c.strokeStyle = "#52330f";
        c.stroke();
        c.beginPath();
        c.arc(x, y, r * 0.65, 0, Math.PI * 2);
        c.strokeStyle = "#b3202a";
        c.lineWidth = 2.2;
        c.stroke();
        c.beginPath();
        c.arc(x, y, r * 0.32, 0, Math.PI * 2);
        c.fillStyle = "#b3202a";
        c.fill();
      }
      c.restore();
    };

    const computeAimPreview = (sx: number, sy: number, dx: number, dy: number) => {
      let closestT = 1600;
      let hitWall: "x" | "y" | null = null;
      let hitPiece: Piece | null = null;
      const r = STRIKER_RADIUS;
      if (dx < -0.001) { const t = (r - sx) / dx; if (t > 0 && t < closestT) { closestT = t; hitWall = "x"; } }
      else if (dx > 0.001) { const t = (1000 - r - sx) / dx; if (t > 0 && t < closestT) { closestT = t; hitWall = "x"; } }
      if (dy < -0.001) { const t = (r - sy) / dy; if (t > 0 && t < closestT) { closestT = t; hitWall = "y"; } }
      else if (dy > 0.001) { const t = (1000 - r - sy) / dy; if (t > 0 && t < closestT) { closestT = t; hitWall = "y"; } }
      for (const p of stateRef.current.pieces) {
        if (!p.alive || p.type === "striker") continue;
        const ox = sx - p.x; const oy = sy - p.y;
        const b = ox * dx + oy * dy;
        const c = ox * ox + oy * oy - (r + p.r) ** 2;
        const disc = b * b - c;
        if (disc >= 0) {
          const t = -b - Math.sqrt(disc);
          if (t > 0 && t < closestT) { closestT = t; hitWall = null; hitPiece = p; }
        }
      }
      const hx = sx + dx * closestT;
      const hy = sy + dy * closestT;
      const pts = [{ x: sx, y: sy }, { x: hx, y: hy }];
      let coinDir: { x: number; y: number } | null = null;
      if (hitWall) {
        pts.push({ x: hx + (hitWall === "x" ? -dx : dx) * 200, y: hy + (hitWall === "y" ? -dy : dy) * 200 });
      } else if (hitPiece) {
        const cdx = hitPiece.x - hx;
        const cdy = hitPiece.y - hy;
        const clen = Math.hypot(cdx, cdy) || 1;
        coinDir = { x: hitPiece.x + (cdx / clen) * 140, y: hitPiece.y + (cdy / clen) * 140 };
      }
      return { pts, hitPiece, hx, hy, coinDir };
    };

    const render = () => {
      const L = layoutRef.current;
      const s = stateRef.current;
      const W = L.width;
      const H = L.height;
      ctx.save();
      ctx.scale(L.dpr, L.dpr);

      const pat = ctx.createPattern(feltCanvas, "repeat");
      ctx.fillStyle = pat || "#0e3821";
      ctx.fillRect(0, 0, W, H);
      const vig = ctx.createRadialGradient(W / 2, H * 0.45, W * 0.2, W / 2, H * 0.5, H * 0.75);
      vig.addColorStop(0, "rgba(0,0,0,0)");
      vig.addColorStop(1, "rgba(0,0,0,0.52)");
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, W, H);

      // Top bar
      const topY = L.pauseBtn.y - 10;
      ctx.fillStyle = "rgba(0,0,0,0.42)";
      ctx.beginPath(); ctx.roundRect(12, topY + 12, 66, 26, 13); ctx.fill();
      ctx.fillStyle = "#e8f2ec"; ctx.font = "600 12px system-ui, sans-serif";
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText("Carrom", 45, topY + 25);

      const bw = 176; const bh = 38; const bx = W / 2 - bw / 2; const by = topY + 10;
      ctx.save();
      ctx.fillStyle = "#143d26"; ctx.strokeStyle = "#e8c36a"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, [16, 16, 8, 8]); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#f5e6b8"; ctx.font = "700 17px Oswald, sans-serif"; ctx.textAlign = "left";
      ctx.fillText("DELHI LOUNGE", bx + 14, by + 20);
      ctx.strokeStyle = "#e8c36a"; ctx.lineWidth = 1.5;
      const mx = bx + bw - 34; const my = by + 28;
      ctx.beginPath();
      ctx.moveTo(mx, my); ctx.lineTo(mx, my - 11); ctx.moveTo(mx + 20, my); ctx.lineTo(mx + 20, my - 11);
      ctx.moveTo(mx + 4, my); ctx.lineTo(mx + 4, my - 9); ctx.arc(mx + 10, my - 9, 6, Math.PI, 0);
      ctx.lineTo(mx + 16, my); ctx.moveTo(mx + 10, my - 15); ctx.lineTo(mx + 10, my - 19);
      ctx.stroke();
      ctx.restore();

      const pb = L.pauseBtn;
      ctx.fillStyle = "#ff8a1f";
      ctx.beginPath(); ctx.roundRect(pb.x + 12, pb.y + 10, 7, 24, 3); ctx.roundRect(pb.x + 25, pb.y + 10, 7, 24, 3); ctx.fill();

      // Player scoreboard row (1-4 players)
      const panelY = topY + 60;
      const seats = SEAT_SIDES_BY_MODE[s.playerMode];
      const boxW = Math.min(92, (W - 24) / seats.length - 6);
      const startX = (W - seats.length * (boxW + 6)) / 2 + 3;
      seats.forEach((_side, idx) => {
        const px = startX + idx * (boxW + 6);
        const isTurn = idx === s.activeSeatIdx && s.screen === "PLAYING";
        const label = s.playerMode === 1 ? (idx === 0 ? "YOU" : "BOT") : `P${idx + 1}`;
        ctx.fillStyle = isTurn ? "rgba(232, 195, 106, 0.2)" : "rgba(0, 0, 0, 0.35)";
        ctx.strokeStyle = isTurn ? "#ffd60a" : "rgba(255, 255, 255, 0.18)";
        ctx.lineWidth = isTurn ? 2.5 : 1;
        ctx.beginPath(); ctx.roundRect(px, panelY, boxW, 92, 12); ctx.fill(); ctx.stroke();

        ctx.fillStyle = isTurn ? "#ffd60a" : "#d9eadf";
        ctx.font = "700 13px Oswald, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(label, px + boxW / 2, panelY + 14);

        const coinType = s.playerMode === 3 ? "white" : getSeatColor(idx);
        drawRealisticPiece(ctx, px + boxW / 2, panelY + 42, 14, coinType);
        ctx.fillStyle = "#f5e6b8";
        ctx.font = "700 19px Oswald, sans-serif";
        ctx.fillText(`${s.scores[idx]}${s.queens[idx] ? " +Q" : ""}`, px + boxW / 2, panelY + 74);
      });

      // Realistic Walnut & Rosewood Corner Frame
      const bx0 = L.boardX; const by0 = L.boardY; const bs = L.boardSize; const ft = L.frameThick;
      ctx.fillStyle = "#3a1d0c";
      ctx.beginPath(); ctx.roundRect(bx0 - ft, by0 - ft, bs + ft * 2, bs + ft * 2, 22); ctx.fill();
      ctx.strokeStyle = "#5c3218"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.roundRect(bx0 - ft + 2, by0 - ft + 2, bs + ft * 2 - 4, bs + ft * 2 - 4, 20); ctx.stroke();

      // Carved lighter wood corner caps (like reference image)
      const capSize = ft * 1.9;
      ctx.fillStyle = "#c48454";
      ctx.strokeStyle = "#6e3b1c";
      ctx.lineWidth = 1.5;
      for (const [cx, cy, rTL, rTR, rBR, rBL] of [
        [bx0 - ft, by0 - ft, 20, 4, 8, 4],
        [bx0 + bs + ft - capSize, by0 - ft, 4, 20, 4, 8],
        [bx0 - ft, by0 + bs + ft - capSize, 4, 8, 4, 20],
        [bx0 + bs + ft - capSize, by0 + bs + ft - capSize, 8, 4, 20, 4],
      ] as Array<[number, number, number, number, number, number]>) {
        ctx.beginPath();
        ctx.roundRect(cx, cy, capSize, capSize, [rTL, rTR, rBR, rBL]);
        ctx.fill();
        ctx.stroke();
      }

      // Inner wood playing area
      ctx.save();
      ctx.translate(bx0, by0);
      ctx.scale(L.scale, L.scale);
      ctx.drawImage(woodCanvas, 0, 0, 1000, 1000);

      // Subtle inner rail shadow
      ctx.strokeStyle = "rgba(30, 12, 2, 0.35)";
      ctx.lineWidth = 16;
      ctx.strokeRect(0, 0, 1000, 1000);

      // Authentic Carrom Board Markings
      ctx.save();
      ctx.globalAlpha = 0.55;
      ctx.strokeStyle = "#4d2712";
      ctx.lineWidth = 3;

      // Center circle & 8-point star mandala
      ctx.beginPath(); ctx.arc(500, 500, 112, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(500, 500, 96, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath();
      for (let i = 0; i < 16; i++) {
        const a = (i * Math.PI) / 8;
        const rad = i % 2 === 0 ? 94 : 40;
        const px = 500 + Math.cos(a) * rad;
        const py = 500 + Math.sin(a) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = "rgba(77, 39, 18, 0.16)";
      ctx.fill();
      ctx.stroke();

      // 4 Baselines with terracotta end circles (matching reference image)
      const drawBaseline = (x1: number, y1: number, x2: number, y2: number, horiz: boolean) => {
        const off = 22;
        ctx.beginPath();
        if (horiz) {
          ctx.moveTo(x1, y1 - off); ctx.lineTo(x2, y2 - off);
          ctx.moveTo(x1, y1 + off); ctx.lineTo(x2, y2 + off);
        } else {
          ctx.moveTo(x1 - off, y1); ctx.lineTo(x2 - off, y2);
          ctx.moveTo(x1 + off, y1); ctx.lineTo(x2 + off, y2);
        }
        ctx.stroke();
        for (const [ex, ey] of [[x1, y1], [x2, y2]] as Array<[number, number]>) {
          ctx.beginPath(); ctx.arc(ex, ey, 22, 0, Math.PI * 2);
          ctx.fillStyle = "#c97459"; ctx.fill(); ctx.stroke();
          ctx.beginPath(); ctx.arc(ex, ey, 15, 0, Math.PI * 2); ctx.stroke();
        }
      };
      drawBaseline(175, BASELINE_OFFSET, 825, BASELINE_OFFSET, true);
      drawBaseline(175, 1000 - BASELINE_OFFSET, 825, 1000 - BASELINE_OFFSET, true);
      drawBaseline(BASELINE_OFFSET, 175, BASELINE_OFFSET, 825, false);
      drawBaseline(1000 - BASELINE_OFFSET, 175, 1000 - BASELINE_OFFSET, 825, false);

      // 4 Diagonal arrows with split-circle barbs
      for (const [sx, sy, ex, ey] of [
        [315, 315, 125, 125],
        [685, 315, 875, 125],
        [315, 685, 125, 875],
        [685, 685, 875, 875],
      ] as Array<[number, number, number, number]>) {
        ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex, ey); ctx.stroke();
        const ang = Math.atan2(ey - sy, ex - sx);
        ctx.beginPath(); ctx.arc(sx, sy, 36, ang + 0.5, ang + Math.PI * 2 - 0.5); ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(ex, ey); ctx.lineTo(ex - Math.cos(ang - 0.45) * 20, ey - Math.sin(ang - 0.45) * 20);
        ctx.moveTo(ex, ey); ctx.lineTo(ex - Math.cos(ang + 0.45) * 20, ey - Math.sin(ang + 0.45) * 20);
        ctx.stroke();
      }
      ctx.restore();

      // Active baseline glow
      if (!isAiTurn() && s.phase === "AIM") {
        const side = getActiveSide();
        ctx.save();
        ctx.strokeStyle = "rgba(255, 214, 10, 0.38)";
        ctx.lineWidth = 10;
        ctx.lineCap = "round";
        ctx.beginPath();
        if (side === "bottom") { ctx.moveTo(175, 1000 - BASELINE_OFFSET); ctx.lineTo(825, 1000 - BASELINE_OFFSET); }
        else if (side === "top") { ctx.moveTo(175, BASELINE_OFFSET); ctx.lineTo(825, BASELINE_OFFSET); }
        else if (side === "left") { ctx.moveTo(BASELINE_OFFSET, 175); ctx.lineTo(BASELINE_OFFSET, 825); }
        else { ctx.moveTo(1000 - BASELINE_OFFSET, 175); ctx.lineTo(1000 - BASELINE_OFFSET, 825); }
        ctx.stroke();
        ctx.restore();
      }

      // 4 Woven-net corner pockets
      for (const pkt of POCKETS) {
        ctx.save();
        ctx.beginPath(); ctx.arc(pkt.x, pkt.y, POCKET_RADIUS, 0, Math.PI * 2);
        ctx.fillStyle = "#0b0b0b"; ctx.fill();
        ctx.clip();
        ctx.strokeStyle = "rgba(180, 150, 110, 0.25)";
        ctx.lineWidth = 2;
        for (let d = -60; d <= 60; d += 12) {
          ctx.beginPath();
          ctx.moveTo(pkt.x + d - 40, pkt.y - 40); ctx.lineTo(pkt.x + d + 40, pkt.y + 40);
          ctx.moveTo(pkt.x + d + 40, pkt.y - 40); ctx.lineTo(pkt.x + d - 40, pkt.y + 40);
          ctx.stroke();
        }
        ctx.restore();
        ctx.beginPath(); ctx.arc(pkt.x, pkt.y, POCKET_RADIUS, 0, Math.PI * 2);
        ctx.strokeStyle = "#261207"; ctx.lineWidth = 7; ctx.stroke();
      }

      for (const pk of s.pocketing) {
        const t = Math.min(1, pk.t / 0.3);
        drawRealisticPiece(ctx, pk.x + (pk.tx - pk.x) * t, pk.y + (pk.ty - pk.y) * t, pk.r * (1 - t), pk.type, 1 - t);
      }

      const aim = getAimData();
      const striker = getStriker();
      if (aim && striker && aim.power >= 0.08) {
        const preview = computeAimPreview(striker.x, striker.y, aim.dirX, aim.dirY);
        const arrowLen = Math.max(48, aim.power * MAX_PULL);
        const ax = striker.x + aim.dirX * arrowLen;
        const ay = striker.y + aim.dirY * arrowLen;
        const pullDist = Math.min(MAX_PULL, Math.hypot(inputRef.current.currX - inputRef.current.startX, inputRef.current.currY - inputRef.current.startY));
        const pxHandle = striker.x - aim.dirX * pullDist;
        const pyHandle = striker.y - aim.dirY * pullDist;

        ctx.save();

        // 1. Translucent power-zone circle around striker
        ctx.fillStyle = "rgba(0, 0, 0, 0.22)";
        ctx.beginPath();
        ctx.arc(striker.x, striker.y, MAX_PULL, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
        ctx.lineWidth = 2;
        ctx.stroke();

        // 2. Pull-back black dotted line + handle dot
        ctx.strokeStyle = "rgba(15, 15, 15, 0.85)";
        ctx.lineWidth = 5;
        ctx.lineCap = "round";
        ctx.setLineDash([2, 11]);
        ctx.beginPath();
        ctx.moveTo(striker.x, striker.y);
        ctx.lineTo(pxHandle, pyHandle);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = "#94a3b8";
        ctx.strokeStyle = "#111827";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(pxHandle, pyHandle, 11, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // 3. White dotted trajectory line ahead of arrow
        ctx.strokeStyle = "rgba(255, 255, 255, 0.9)";
        ctx.lineWidth = 5;
        ctx.setLineDash([2, 13]);
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        for (let i = 1; i < preview.pts.length; i++) ctx.lineTo(preview.pts[i]!.x, preview.pts[i]!.y);
        ctx.stroke();

        // Ghost striker ring & post-impact coin trajectory
        if (preview.hitPiece) {
          ctx.setLineDash([]);
          ctx.strokeStyle = "rgba(255, 255, 255, 0.65)";
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.arc(preview.hx, preview.hy, STRIKER_RADIUS, 0, Math.PI * 2);
          ctx.stroke();
          if (preview.coinDir) {
            ctx.strokeStyle = "rgba(255, 255, 255, 0.8)";
            ctx.lineWidth = 4;
            ctx.setLineDash([2, 11]);
            ctx.beginPath();
            ctx.moveTo(preview.hitPiece.x, preview.hitPiece.y);
            ctx.lineTo(preview.coinDir.x, preview.coinDir.y);
            ctx.stroke();
          }
        }
        ctx.setLineDash([]);

        // 4. Gradient-filled power arrow (yellow -> orange -> red) with red arrowhead
        const ang = Math.atan2(aim.dirY, aim.dirX);
        const shaftEndX = striker.x + aim.dirX * Math.max(16, arrowLen - 20);
        const shaftEndY = striker.y + aim.dirY * Math.max(16, arrowLen - 20);
        const grad = ctx.createLinearGradient(striker.x, striker.y, ax, ay);
        grad.addColorStop(0, "#fde047");
        grad.addColorStop(0.55, "#fb923c");
        grad.addColorStop(1, "#ef4444");

        // Dark red outline + gradient fill shaft
        ctx.strokeStyle = "#7f1d1d";
        ctx.lineWidth = 14;
        ctx.beginPath();
        ctx.moveTo(striker.x, striker.y);
        ctx.lineTo(shaftEndX, shaftEndY);
        ctx.stroke();

        ctx.strokeStyle = grad;
        ctx.lineWidth = 9;
        ctx.beginPath();
        ctx.moveTo(striker.x, striker.y);
        ctx.lineTo(shaftEndX, shaftEndY);
        ctx.stroke();

        // Sharp red arrowhead
        ctx.fillStyle = "#ef4444";
        ctx.strokeStyle = "#7f1d1d";
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(ax + Math.cos(ang) * 6, ay + Math.sin(ang) * 6);
        ctx.lineTo(shaftEndX + Math.cos(ang + Math.PI / 2) * 16, shaftEndY + Math.sin(ang + Math.PI / 2) * 16);
        ctx.lineTo(shaftEndX + Math.cos(ang - Math.PI / 2) * 16, shaftEndY + Math.sin(ang - Math.PI / 2) * 16);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.restore();
      }

      for (const p of s.pieces) {
        if (p.alive) drawRealisticPiece(ctx, p.x, p.y, p.r, p.type);
      }

      if (s.handHintVisible && striker && s.activeSeatIdx === 0 && s.phase === "AIM") {
        const bob = Math.sin(s.handTime * Math.PI * 2) * 8;
        const hx = striker.x + 12; const hy = striker.y + 42 + bob;
        ctx.save();
        ctx.fillStyle = "#e8b48a"; ctx.strokeStyle = "#4a2a14"; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.roundRect(hx - 14, hy, 28, 34, 12); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.roundRect(hx - 8, hy - 22, 14, 28, 7); ctx.fill(); ctx.stroke();
        ctx.restore();
      }

      if (s.instructionAlpha > 0.01 && s.screen === "PLAYING") {
        ctx.save();
        ctx.globalAlpha = s.instructionAlpha; ctx.fillStyle = "#fff";
        ctx.shadowColor = "rgba(0,0,0,0.8)"; ctx.shadowBlur = 10;
        ctx.font = "700 32px Oswald, sans-serif"; ctx.textAlign = "center";
        ctx.fillText("DRAG THE STRIKER TO AIM AND", 500, 225);
        ctx.fillText("CHOOSE THE POWER OF YOUR STRIKE", 500, 268);
        ctx.restore();
      }

      if (s.bannerTimer > 0 || s.screen === "GAMEOVER") {
        ctx.save();
        ctx.fillStyle = "rgba(0,0,0,0.75)"; ctx.beginPath(); ctx.roundRect(210, 420, 580, 140, 24); ctx.fill();
        ctx.fillStyle = s.bannerColor; ctx.font = "700 68px Oswald, sans-serif";
        ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.fillText(s.bannerText, 500, 475);
        if (s.screen === "GAMEOVER") {
          ctx.fillStyle = "#e8f2ec"; ctx.font = "600 24px Oswald, sans-serif";
          ctx.fillText("Tap Pause / Restart to play again", 500, 532);
        }
        ctx.restore();
      }
      ctx.restore();

      const tr = L.trayRect;
      ctx.fillStyle = "#165c36"; ctx.strokeStyle = "#4a2a14"; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.roundRect(tr.x, tr.y, tr.w, tr.h, 18); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#0b301c"; ctx.beginPath(); ctx.roundRect(tr.x + 12, tr.y + 10, tr.w - 24, tr.h - 20, 12); ctx.fill();
      if (s.phase === "AIM" && !isAiTurn()) {
        drawRealisticPiece(ctx, tr.x + tr.w / 2, tr.y + tr.h / 2, 16, "striker", 0.65);
      }

      const sb = L.soundBtn;
      ctx.fillStyle = "rgba(10,24,16,0.88)"; ctx.strokeStyle = "#e8c36a"; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(sb.x, sb.y, sb.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#fff"; ctx.strokeStyle = "#fff"; ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(sb.x - 8, sb.y - 3); ctx.lineTo(sb.x - 3, sb.y - 3);
      ctx.lineTo(sb.x + 3, sb.y - 8); ctx.lineTo(sb.x + 3, sb.y + 8);
      ctx.lineTo(sb.x - 3, sb.y + 3); ctx.lineTo(sb.x - 8, sb.y + 3); ctx.closePath(); ctx.fill();
      if (s.muted) {
        ctx.strokeStyle = "#ff3b30";
        ctx.beginPath(); ctx.moveTo(sb.x + 6, sb.y - 5); ctx.lineTo(sb.x + 12, sb.y + 5);
        ctx.moveTo(sb.x + 12, sb.y - 5); ctx.lineTo(sb.x + 6, sb.y + 5); ctx.stroke();
      } else {
        ctx.beginPath(); ctx.arc(sb.x + 5, sb.y, 5, -0.8, 0.8); ctx.stroke();
      }
      ctx.restore();
    };

    const screenToBoard = (clientX: number, clientY: number) => {
      const rect = canvas.getBoundingClientRect();
      const px = clientX - rect.left;
      const py = clientY - rect.top;
      const L = layoutRef.current;
      return { x: (px - L.boardX) / L.scale, y: (py - L.boardY) / L.scale, px, py };
    };

    const slideStrikerTo = (ptX: number, ptY: number) => {
      const striker = getStriker();
      if (!striker) return;
      const side = getActiveSide();
      if (side === "bottom" || side === "top") {
        striker.x = Math.max(BASELINE_MIN, Math.min(BASELINE_MAX, ptX));
      } else {
        striker.y = Math.max(BASELINE_MIN, Math.min(BASELINE_MAX, ptY));
      }
    };

    const isNearActiveBaseline = (ptX: number, ptY: number, ptPx: number, ptPy: number) => {
      const L = layoutRef.current;
      if (ptPy >= L.trayRect.y && ptPy <= L.trayRect.y + L.trayRect.h) return true;
      const side = getActiveSide();
      if (side === "bottom") return ptY >= 770 && ptY <= 920 && ptX >= 120 && ptX <= 880;
      if (side === "top") return ptY >= 80 && ptY <= 230 && ptX >= 120 && ptX <= 880;
      if (side === "left") return ptX >= 80 && ptX <= 230 && ptY >= 120 && ptY <= 880;
      return ptX >= 770 && ptX <= 920 && ptY >= 120 && ptY <= 880;
    };

    const onPointerDown = (e: PointerEvent) => {
      const inp = inputRef.current;
      if (inp.activePointerId !== null) return;
      const pt = screenToBoard(e.clientX, e.clientY);
      const L = layoutRef.current;
      const s = stateRef.current;

      if (Math.hypot(pt.px - L.soundBtn.x, pt.py - L.soundBtn.y) <= L.soundBtn.r + 6) {
        s.muted = !s.muted;
        return;
      }
      if (
        s.screen === "PLAYING" &&
        pt.px >= L.pauseBtn.x && pt.px <= L.pauseBtn.x + L.pauseBtn.w &&
        pt.py >= L.pauseBtn.y && pt.py <= L.pauseBtn.y + L.pauseBtn.h
      ) {
        s.screen = "PAUSED";
        setUiScreen("PAUSED");
        return;
      }
      if (s.screen !== "PLAYING" || isAiTurn() || s.phase !== "AIM") return;
      const striker = getStriker();
      if (!striker || !striker.alive) return;

      inp.activePointerId = e.pointerId;
      canvas.setPointerCapture(e.pointerId);
      if (Math.hypot(pt.x - striker.x, pt.y - striker.y) <= 64) {
        inp.mode = "aim";
        inp.startX = pt.x; inp.startY = pt.y;
        inp.currX = pt.x; inp.currY = pt.y;
        s.handHintVisible = false;
      } else if (isNearActiveBaseline(pt.x, pt.y, pt.px, pt.py)) {
        inp.mode = "slide";
        slideStrikerTo(pt.x, pt.y);
      } else {
        inp.activePointerId = null;
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const inp = inputRef.current;
      if (e.pointerId !== inp.activePointerId) return;
      const pt = screenToBoard(e.clientX, e.clientY);
      if (inp.mode === "aim") {
        inp.currX = pt.x; inp.currY = pt.y;
      } else if (inp.mode === "slide") {
        slideStrikerTo(pt.x, pt.y);
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      const inp = inputRef.current;
      if (e.pointerId !== inp.activePointerId) return;
      if (inp.mode === "aim") {
        const aim = getAimData();
        const striker = getStriker();
        if (aim && striker && aim.power >= 0.08) {
          striker.vx = aim.dirX * aim.power * MAX_LAUNCH_SPEED;
          striker.vy = aim.dirY * aim.power * MAX_LAUNCH_SPEED;
          playSound("launch");
          stateRef.current.phase = "SIMULATING";
          stateRef.current.firstShotDone = true;
        }
      }
      inp.activePointerId = null;
      inp.mode = null;
    };

    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerup", onPointerUp);
    canvas.addEventListener("pointercancel", onPointerUp);
    window.addEventListener("resize", computeLayout);
    window.addEventListener("orientationchange", computeLayout);

    computeLayout();
    stateRef.current.pieces = setupPieces();

    let lastTime = performance.now();
    let acc = 0;
    let rafId = 0;
    const loop = (now: number) => {
      const rawDt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      const s = stateRef.current;

      if (s.screen === "PLAYING") {
        s.handTime += rawDt;
        if (s.firstShotDone && s.instructionAlpha > 0) s.instructionAlpha = Math.max(0, s.instructionAlpha - rawDt / 0.4);
        if (s.bannerTimer > 0) s.bannerTimer = Math.max(0, s.bannerTimer - rawDt);
        for (let i = s.pocketing.length - 1; i >= 0; i--) {
          s.pocketing[i]!.t += rawDt;
          if (s.pocketing[i]!.t >= 0.3) s.pocketing.splice(i, 1);
        }
        if (s.phase === "AI_THINK") {
          s.aiTimer -= rawDt;
          if (s.aiTimer <= 0) { computeAIShot(); s.phase = "AI_SLIDE"; }
        } else if (s.phase === "AI_SLIDE") {
          const striker = getStriker();
          if (striker) {
            const diffX = s.aiTargetX - striker.x;
            if (Math.abs(diffX) > 4) {
              striker.x += Math.sign(diffX) * Math.min(Math.abs(diffX), 420 * rawDt);
            } else {
              striker.x = s.aiTargetX;
              const spd = s.aiShot.power * MAX_LAUNCH_SPEED;
              striker.vx = Math.cos(s.aiShot.angle) * spd;
              striker.vy = Math.sin(s.aiShot.angle) * spd;
              playSound("launch");
              s.phase = "SIMULATING";
            }
          }
        } else if (s.phase === "SIMULATING") {
          acc += rawDt;
          while (acc >= FIXED_DT) {
            acc -= FIXED_DT;
            const striker = getStriker();
            const substeps = striker && Math.hypot(striker.vx, striker.vy) > 1500 ? 4 : 1;
            for (let sub = 0; sub < substeps; sub++) stepPhysicsSubstep(FIXED_DT / substeps);
          }
          const moving = s.pieces.some((p) => p.alive && (Math.abs(p.vx) > 0 || Math.abs(p.vy) > 0));
          if (!moving && s.pocketing.length === 0) evaluateShotAndAdvanceTurn();
        }
      }

      render();
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafId);
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointercancel", onPointerUp);
      window.removeEventListener("resize", computeLayout);
      window.removeEventListener("orientationchange", computeLayout);
    };
  }, []);

  useEffect(() => {
    if (uiScreen !== "PAUSED") return;
    const dc = diagramRef.current;
    if (!dc) return;
    const dctx = dc.getContext("2d");
    if (!dctx) return;
    dctx.fillStyle = "#d4a16e";
    dctx.fillRect(0, 0, 300, 170);
    dctx.strokeStyle = "#3a1d0c";
    dctx.lineWidth = 6;
    dctx.strokeRect(3, 3, 294, 164);
    dctx.save();
    dctx.strokeStyle = "#ffd60a";
    dctx.lineWidth = 3;
    dctx.setLineDash([8, 6]);
    dctx.beginPath();
    dctx.moveTo(90, 132);
    dctx.lineTo(250, 48);
    dctx.lineTo(185, 16);
    dctx.stroke();
    dctx.setLineDash([]);
    dctx.fillStyle = "#4cd964";
    dctx.beginPath();
    dctx.moveTo(180, 14);
    dctx.lineTo(195, 14);
    dctx.lineTo(187, 26);
    dctx.closePath();
    dctx.fill();
    dctx.restore();
    dctx.fillStyle = "#f0d47a";
    dctx.strokeStyle = "#52330f";
    dctx.lineWidth = 2;
    dctx.beginPath();
    dctx.arc(90, 132, 14, 0, Math.PI * 2);
    dctx.fill();
    dctx.stroke();
  }, [uiScreen]);

  const oswaldFont = { fontFamily: "'Oswald', 'Arial Narrow', sans-serif" };

  return (
    <div className="relative flex h-[100dvh] w-full items-center justify-center overflow-hidden bg-[#071f12] text-white select-none">
      <canvas ref={canvasRef} className="block max-h-full max-w-full touch-none" />

      {uiScreen === "START" && (
        <div className="fixed inset-0 z-20 flex items-center justify-center bg-[#061c10]/90 p-5 backdrop-blur-md">
          <div className="w-full max-w-[390px] rounded-[20px] border-2 border-[#e8c36a] bg-gradient-to-b from-[#103e25] to-[#092415] p-5 text-center shadow-2xl">
            <h1 className="text-5xl font-bold tracking-widest text-[#f5e6b8]" style={oswaldFont}>
              CARROM
            </h1>
            <div
              className="mx-auto mt-2 mb-4 inline-flex items-center gap-2 rounded-t-2xl rounded-b-lg border-2 border-[#e8c36a] bg-gradient-to-b from-[#1b4d31] to-[#0d2b1a] px-4 py-1 text-base font-bold tracking-wider text-[#f5e6b8]"
              style={oswaldFont}
            >
              <span>DELHI LOUNGE</span>
              <svg width="20" height="16" viewBox="0 0 24 18" fill="none" stroke="#e8c36a" strokeWidth="1.6">
                <path d="M3 16V8M3 8L4.5 5L6 8M21 16V8M21 8L19.5 5L18 8M7 16V10C7 6.5 17 6.5 17 10V16M12 6.5V3.5M1 16H23" strokeLinecap="round" />
              </svg>
            </div>

            <div className="mb-1.5 text-xs tracking-wider text-[#b7d7c2] uppercase">Players</div>
            <div className="mb-3 grid grid-cols-4 gap-1.5">
              {([1, 2, 3, 4] as PlayerMode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setPlayerMode(m)}
                  className={`rounded-lg border py-2 text-sm font-semibold ${
                    playerMode === m
                      ? "border-[#fff3c4] bg-[#e8c36a] text-[#162312]"
                      : "border-[#e8c36a]/35 bg-black/30 text-[#d7e8dc]"
                  }`}
                  style={oswaldFont}
                >
                  {m === 1 ? "1P Bot" : `${m}P`}
                </button>
              ))}
            </div>

            {playerMode === 1 && (
              <>
                <div className="mb-1.5 text-xs tracking-wider text-[#b7d7c2] uppercase">Bot Difficulty</div>
                <div className="mb-3 grid grid-cols-3 gap-1.5">
                  {(["easy", "medium", "hard"] as Difficulty[]).map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setDifficulty(d)}
                      className={`rounded-lg border py-2 text-sm font-semibold capitalize ${
                        difficulty === d
                          ? "border-[#fff3c4] bg-[#e8c36a] text-[#162312]"
                          : "border-[#e8c36a]/35 bg-black/30 text-[#d7e8dc]"
                      }`}
                      style={oswaldFont}
                    >
                      {d}
                    </button>
                  ))}
                </div>
              </>
            )}

            <div className="mb-1.5 text-xs tracking-wider text-[#b7d7c2] uppercase">P1 Coins</div>
            <div className="mb-3 grid grid-cols-2 gap-1.5">
              {(["white", "black"] as CoinColor[]).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setHumanColor(c)}
                  className={`rounded-lg border py-2 text-sm font-semibold ${
                    humanColor === c
                      ? "border-[#fff3c4] bg-[#e8c36a] text-[#162312]"
                      : "border-[#e8c36a]/35 bg-black/30 text-[#d7e8dc]"
                  }`}
                  style={oswaldFont}
                >
                  {c === "white" ? "Play White" : "Play Black"}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={startNewMatch}
              className="mt-2 w-full rounded-xl border-2 border-[#4cd964] bg-gradient-to-r from-[#a8e044] via-[#ffd60a] to-[#ffea61] py-3 text-xl font-bold text-[#14220f] shadow-lg"
              style={oswaldFont}
            >
              {playerMode === 1 ? "Play vs Computer" : `Start ${playerMode}-Player Match`}
            </button>
            <button
              type="button"
              onClick={() => setUiScreen("HOW")}
              className="mt-2 w-full rounded-xl border border-[#e8c36a]/50 bg-black/30 py-2.5 text-base font-semibold text-[#f5e6b8]"
              style={oswaldFont}
            >
              How to Play
            </button>
            <button
              type="button"
              onClick={() => void leaveRoom()}
              className="mt-2 w-full rounded-xl border border-white/20 bg-black/20 py-2 text-sm text-[#b7d7c2]"
            >
              Back to Lobby
            </button>
          </div>
        </div>
      )}

      {uiScreen === "PAUSED" && (
        <div className="fixed inset-0 z-20 flex items-center justify-center bg-[#061c10]/90 p-5 backdrop-blur-md">
          <div className="w-full max-w-[390px] rounded-[20px] border-2 border-[#e8c36a] bg-gradient-to-b from-[#103e25] to-[#092415] p-5 text-center shadow-2xl">
            <h2 className="text-4xl font-bold text-[#f5e6b8]" style={oswaldFont}>
              Game Controls
            </h2>
            <canvas
              ref={diagramRef}
              width={300}
              height={170}
              className="mx-auto my-3 block w-full max-w-[300px] rounded-xl border border-[#e8c36a]/40"
            />
            <p className="mb-3 text-base text-[#f5e6b8]" style={oswaldFont}>
              Slide along your baseline, then drag the striker back and release to shoot!
            </p>
            <button
              type="button"
              onClick={() => {
                stateRef.current.screen = "PLAYING";
                setUiScreen("PLAYING");
              }}
              className="w-full rounded-xl border-2 border-[#4cd964] bg-gradient-to-r from-[#a8e044] via-[#ffd60a] to-[#ffea61] py-3 text-xl font-bold text-[#14220f]"
              style={oswaldFont}
            >
              RESUME GAME
            </button>
            <button
              type="button"
              onClick={startNewMatch}
              className="mt-2 w-full rounded-xl border border-[#e8c36a]/50 bg-black/30 py-2.5 text-base font-semibold text-[#f5e6b8]"
              style={oswaldFont}
            >
              Restart Match
            </button>
            <button
              type="button"
              onClick={() => {
                stateRef.current.screen = "START";
                setUiScreen("START");
              }}
              className="mt-2 w-full rounded-xl border border-[#e8c36a]/50 bg-black/30 py-2.5 text-base font-semibold text-[#f5e6b8]"
              style={oswaldFont}
            >
              Main Menu
            </button>
          </div>
        </div>
      )}

      {uiScreen === "HOW" && (
        <div className="fixed inset-0 z-20 flex items-center justify-center bg-[#061c10]/90 p-5 backdrop-blur-md">
          <div className="w-full max-w-[390px] rounded-[20px] border-2 border-[#e8c36a] bg-gradient-to-b from-[#103e25] to-[#092415] p-5 text-center shadow-2xl">
            <h2 className="text-3xl font-bold text-[#f5e6b8]" style={oswaldFont}>
              How to Play
            </h2>
            <ul className="my-3 list-disc space-y-1.5 pl-5 text-left text-xs leading-relaxed text-[#d8ebdf]">
              <li><strong>1–4 Players:</strong> Play 1P vs Computer, 2P/3P Free-for-All, or 4P (2v2 opposite partners).</li>
              <li><strong>Position:</strong> Slide along your active baseline to place the striker.</li>
              <li><strong>Aim &amp; Strike:</strong> Pull back on the striker like a slingshot and release to shoot.</li>
              <li><strong>Queen (+3):</strong> Pocket the red Queen and cover it with a valid coin on the same shot.</li>
            </ul>
            <button
              type="button"
              onClick={() => setUiScreen("START")}
              className="w-full rounded-xl border-2 border-[#4cd964] bg-gradient-to-r from-[#a8e044] via-[#ffd60a] to-[#ffea61] py-3 text-xl font-bold text-[#14220f]"
              style={oswaldFont}
            >
              GOT IT
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
