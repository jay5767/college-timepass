import { useEffect, useRef, useState } from "react";
import type { GamePlayProps } from "../../registry/GameRegistry";
import { useSocket } from "../../context/SocketContext";

type Difficulty = "easy" | "medium" | "hard";
type CoinColor = "white" | "black";
type PieceType = "white" | "black" | "queen" | "striker";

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
const POCKET_RADIUS = 42;
const BASELINE_HUMAN_Y = 840;
const BASELINE_AI_Y = 160;
const BASELINE_MIN_X = 170;
const BASELINE_MAX_X = 830;
const MAX_PULL = 220;
const MAX_LAUNCH_SPEED = 2600;
const LINEAR_FRICTION_COIN = 1.1;
const LINEAR_FRICTION_STRIKER = 0.9;
const STOP_SPEED = 6;
const FIXED_DT = 1 / 120;
const POCKETS = [
  { x: 55, y: 55 },
  { x: 945, y: 55 },
  { x: 55, y: 945 },
  { x: 945, y: 945 },
];

export function CarromPlay({ room }: GamePlayProps) {
  const { leaveRoom } = useSocket();
  const initialView = (room.gameView ?? {}) as Partial<{
    difficulty: Difficulty;
    humanColor: CoinColor;
  }>;

  const [uiScreen, setUiScreen] = useState<"START" | "PLAYING" | "PAUSED" | "HOW">("START");
  const [difficulty, setDifficulty] = useState<Difficulty>(initialView.difficulty ?? "medium");
  const [humanColor, setHumanColor] = useState<CoinColor>(initialView.humanColor ?? "white");

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const diagramRef = useRef<HTMLCanvasElement | null>(null);

  const stateRef = useRef({
    screen: "START" as "START" | "PLAYING" | "PAUSED" | "GAMEOVER",
    difficulty: (initialView.difficulty ?? "medium") as Difficulty,
    humanColor: (initialView.humanColor ?? "white") as CoinColor,
    aiColor: ((initialView.humanColor ?? "white") === "white" ? "black" : "white") as CoinColor,
    turn: "human" as "human" | "ai",
    phase: "AIM" as "AIM" | "SIMULATING" | "AI_THINK" | "AI_SLIDE",
    pot: 50,
    humanCoins: 0,
    aiCoins: 0,
    humanQueen: false,
    aiQueen: false,
    pieces: [] as Piece[],
    pocketing: [] as PocketingAnim[],
    shotPocketedOwn: 0,
    shotPocketedOpp: 0,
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
  });

  stateRef.current.difficulty = difficulty;
  stateRef.current.humanColor = humanColor;
  stateRef.current.aiColor = humanColor === "white" ? "black" : "white";

  const layoutRef = useRef({
    width: 390,
    height: 844,
    dpr: 1,
    boardX: 0,
    boardY: 0,
    boardSize: 358,
    frameThick: 14,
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

  const playSound = (kind: "launch" | "click" | "pocket" | "foul", intensity = 1) => {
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
    const now = c.currentTime;
    const osc = c.createOscillator();
    const gain = c.createGain();
    if (kind === "launch") {
      osc.type = "triangle";
      osc.frequency.setValueAtTime(190, now);
      osc.frequency.exponentialRampToValueAtTime(55, now + 0.12);
      gain.gain.setValueAtTime(0.28, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
      osc.connect(gain).connect(c.destination);
      osc.start(now);
      osc.stop(now + 0.13);
    } else if (kind === "click") {
      osc.type = "sine";
      osc.frequency.setValueAtTime(920 + Math.random() * 180, now);
      osc.frequency.exponentialRampToValueAtTime(340, now + 0.035);
      gain.gain.setValueAtTime(Math.min(0.22, 0.08 * intensity), now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
      osc.connect(gain).connect(c.destination);
      osc.start(now);
      osc.stop(now + 0.04);
    } else if (kind === "pocket") {
      osc.type = "sine";
      osc.frequency.setValueAtTime(420, now);
      osc.frequency.exponentialRampToValueAtTime(140, now + 0.18);
      gain.gain.setValueAtTime(0.25, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);
      osc.connect(gain).connect(c.destination);
      osc.start(now);
      osc.stop(now + 0.19);
    } else {
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(180, now);
      osc.frequency.linearRampToValueAtTime(120, now + 0.25);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      osc.connect(gain).connect(c.destination);
      osc.start(now);
      osc.stop(now + 0.26);
    }
  };

  function setupPieces(): Piece[] {
    const pieces: Piece[] = [];
    let id = 1;
    pieces.push({ id: id++, type: "queen", x: 500, y: 500, vx: 0, vy: 0, r: COIN_RADIUS, mass: 1, alive: true });
    const r1 = 88;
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
    const r2 = 176;
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6 - Math.PI / 2;
      pieces.push({
        id: id++,
        type: i % 2 === 0 ? "black" : "white",
        x: 500 + Math.cos(a) * r2,
        y: 500 + Math.sin(a) * r2,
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
      y: BASELINE_HUMAN_Y,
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
    s.turn = "human";
    s.phase = "AIM";
    s.pot = 50;
    s.humanCoins = 0;
    s.aiCoins = 0;
    s.humanQueen = false;
    s.aiQueen = false;
    s.pieces = setupPieces();
    s.pocketing = [];
    s.shotPocketedOwn = 0;
    s.shotPocketedOpp = 0;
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

    // Offscreen textures
    const feltCanvas = document.createElement("canvas");
    feltCanvas.width = 128;
    feltCanvas.height = 128;
    const fctx = feltCanvas.getContext("2d")!;
    const fImg = fctx.createImageData(128, 128);
    for (let i = 0; i < fImg.data.length; i += 4) {
      const n = (Math.random() - 0.5) * 18;
      fImg.data[i] = Math.max(0, Math.min(255, 15 + n));
      fImg.data[i + 1] = Math.max(0, Math.min(255, 61 + n));
      fImg.data[i + 2] = Math.max(0, Math.min(255, 36 + n));
      fImg.data[i + 3] = 255;
    }
    fctx.putImageData(fImg, 0, 0);

    const woodCanvas = document.createElement("canvas");
    woodCanvas.width = 512;
    woodCanvas.height = 512;
    const wctx = woodCanvas.getContext("2d")!;
    const wg = wctx.createRadialGradient(256, 256, 30, 256, 256, 360);
    wg.addColorStop(0, "#c98f4e");
    wg.addColorStop(1, "#a86b32");
    wctx.fillStyle = wg;
    wctx.fillRect(0, 0, 512, 512);
    wctx.strokeStyle = "rgba(88, 44, 14, 0.08)";
    wctx.lineWidth = 2;
    for (let i = -512; i < 1024; i += 9) {
      wctx.beginPath();
      wctx.moveTo(i, 0);
      wctx.bezierCurveTo(i + 120, 170, i + 260, 340, i + 420, 512);
      wctx.stroke();
    }

    const computeLayout = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const portraitW = Math.min(vw, 460);
      const topReserve = 64 + 130;
      const bottomReserve = 96;
      const totalBoardOuter = Math.min(portraitW * 0.92, Math.max(220, vh - topReserve - bottomReserve));
      const frameThick = Math.round(totalBoardOuter * 0.04);
      const innerBoard = totalBoardOuter - frameThick * 2;
      const L = layoutRef.current;
      L.width = portraitW;
      L.height = vh;
      L.dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.style.width = `${portraitW}px`;
      canvas.style.height = `${vh}px`;
      canvas.width = Math.floor(portraitW * L.dpr);
      canvas.height = Math.floor(vh * L.dpr);

      const contentHeight = topReserve + totalBoardOuter + 90;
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
        h: 64,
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

    const resetStrikerForTurn = () => {
      const s = stateRef.current;
      const y = s.turn === "human" ? BASELINE_HUMAN_Y : BASELINE_AI_Y;
      const pos = findNearestFreeSpot(500, y, STRIKER_RADIUS);
      const clampedX = Math.max(BASELINE_MIN_X, Math.min(BASELINE_MAX_X, pos.x));
      let striker = getStriker();
      if (!striker) {
        striker = { id: 99, type: "striker", x: clampedX, y, vx: 0, vy: 0, r: STRIKER_RADIUS, mass: 2.2, alive: true };
        s.pieces.push(striker);
      } else {
        striker.x = clampedX;
        striker.y = y;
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
      for (const p of alive) {
        if (p.x - p.r < 0) { p.x = p.r; p.vx = Math.abs(p.vx) * 0.85; p.vy *= 0.97; }
        else if (p.x + p.r > LOGICAL_SIZE) { p.x = LOGICAL_SIZE - p.r; p.vx = -Math.abs(p.vx) * 0.85; p.vy *= 0.97; }
        if (p.y - p.r < 0) { p.y = p.r; p.vy = Math.abs(p.vy) * 0.85; p.vx *= 0.97; }
        else if (p.y + p.r > LOGICAL_SIZE) { p.y = LOGICAL_SIZE - p.r; p.vy = -Math.abs(p.vy) * 0.85; p.vx *= 0.97; }
      }
      const nowMs = performance.now();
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
              const jImp = (-(1 + 0.85) * vn) / invSum;
              p1.vx -= jImp * inv1 * nx;
              p1.vy -= jImp * inv1 * ny;
              p2.vx += jImp * inv2 * nx;
              p2.vy += jImp * inv2 * ny;
              if (Math.abs(jImp) > 85) {
                const key = p1.id < p2.id ? `${p1.id}-${p2.id}` : `${p2.id}-${p1.id}`;
                const last = s.pairSoundTime.get(key) || 0;
                if (nowMs - last > 60) {
                  s.pairSoundTime.set(key, nowMs);
                  playSound("click", Math.min(2.5, Math.abs(jImp) / 450));
                }
              }
            }
          }
        }
      }
      const activeColor = s.turn === "human" ? s.humanColor : s.aiColor;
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
            else if (p.type === activeColor) s.shotPocketedOwn += 1;
            else s.shotPocketedOpp += 1;
            break;
          }
        }
      }
    };

    const evaluateShotAndAdvanceTurn = () => {
      const s = stateRef.current;
      const isHuman = s.turn === "human";
      const activeColor = isHuman ? s.humanColor : s.aiColor;
      if (isHuman) {
        s.humanCoins += s.shotPocketedOwn;
        s.aiCoins += s.shotPocketedOpp;
      } else {
        s.aiCoins += s.shotPocketedOwn;
        s.humanCoins += s.shotPocketedOpp;
      }
      const hasFoul = s.shotStrikerFoul || s.shotPocketedOpp > 0;
      if (s.shotPocketedQueen) {
        if (s.shotPocketedOwn > 0 && !s.shotStrikerFoul) {
          if (isHuman) s.humanQueen = true;
          else s.aiQueen = true;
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
        if (isHuman && s.humanCoins > 0) {
          s.humanCoins -= 1;
          const spot = findNearestFreeSpot(500, 500, COIN_RADIUS);
          s.pieces.push({ id: Date.now() + Math.random(), type: activeColor, x: spot.x, y: spot.y, vx: 0, vy: 0, r: COIN_RADIUS, mass: 1, alive: true });
        } else if (!isHuman && s.aiCoins > 0) {
          s.aiCoins -= 1;
          const spot = findNearestFreeSpot(500, 500, COIN_RADIUS);
          s.pieces.push({ id: Date.now() + Math.random(), type: activeColor, x: spot.x, y: spot.y, vx: 0, vy: 0, r: COIN_RADIUS, mass: 1, alive: true });
        }
      }
      const humanTotal = s.humanCoins + (s.humanQueen ? 3 : 0);
      const aiTotal = s.aiCoins + (s.aiQueen ? 3 : 0);
      const whiteLeft = s.pieces.some((p) => p.alive && p.type === "white");
      const blackLeft = s.pieces.some((p) => p.alive && p.type === "black");
      const humanCleared = s.humanColor === "white" ? !whiteLeft : !blackLeft;
      const aiCleared = s.aiColor === "white" ? !whiteLeft : !blackLeft;
      if (humanCleared || aiCleared || humanTotal >= 10 || aiTotal >= 10) {
        s.screen = "GAMEOVER";
        if (s.humanCoins > s.aiCoins || humanTotal > aiTotal) {
          s.bannerText = "YOU WIN"; s.bannerColor = "#ffd60a";
        } else if (s.aiCoins > s.humanCoins || aiTotal > humanTotal) {
          s.bannerText = "OPPONENT WINS"; s.bannerColor = "#ff3b30";
        } else if (s.humanQueen) {
          s.bannerText = "YOU WIN"; s.bannerColor = "#ffd60a";
        } else if (s.aiQueen) {
          s.bannerText = "OPPONENT WINS"; s.bannerColor = "#ff3b30";
        } else {
          s.bannerText = "DRAW"; s.bannerColor = "#f5e6b8";
        }
        return;
      }
      if (!(s.shotPocketedOwn > 0 && !hasFoul)) {
        s.turn = s.turn === "human" ? "ai" : "human";
      }
      s.shotPocketedOwn = 0;
      s.shotPocketedOpp = 0;
      s.shotPocketedQueen = false;
      s.shotStrikerFoul = false;
      resetStrikerForTurn();
      if (s.turn === "ai") {
        s.phase = "AI_THINK";
        s.aiTimer = s.difficulty === "easy" ? 1.0 : s.difficulty === "medium" ? 0.7 : 0.45;
      } else {
        s.phase = "AIM";
      }
    };

    const rayBlocked = (x1: number, y1: number, x2: number, y2: number, ignoreId: number) => {
      const dx = x2 - x1;
      const dy = y2 - y1;
      const len = Math.hypot(dx, dy);
      if (len < 1) return false;
      const ux = dx / len;
      const uy = dy / len;
      for (const p of stateRef.current.pieces) {
        if (!p.alive || p.type === "striker" || p.id === ignoreId) continue;
        const px = p.x - x1;
        const py = p.y - y1;
        const proj = px * ux + py * uy;
        if (proj <= 0 || proj >= len) continue;
        if (Math.abs(px * uy - py * ux) < p.r + STRIKER_RADIUS - 4) return true;
      }
      return false;
    };

    const computeAIShot = () => {
      const s = stateRef.current;
      const targets = s.pieces.filter((p) => p.alive && (p.type === s.aiColor || p.type === "queen"));
      const candidates: Array<{ sx: number; aimX: number; aimY: number; power: number; score: number }> = [];
      const diffFactor = s.difficulty === "hard" ? 1.35 : s.difficulty === "medium" ? 1.0 : 0.75;
      for (const coin of targets) {
        const val = coin.type === "queen" ? 3 : 1;
        const pkts = [...POCKETS.map((p) => ({ ...p, isBank: false }))];
        if (s.difficulty === "hard") {
          for (const pkt of POCKETS) {
            pkts.push({ x: -pkt.x, y: pkt.y, isBank: true });
            pkts.push({ x: 2000 - pkt.x, y: pkt.y, isBank: true });
          }
        }
        for (const pkt of pkts) {
          const dx = pkt.x - coin.x;
          const dy = pkt.y - coin.y;
          const distToPkt = Math.hypot(dx, dy) || 1;
          const ux = dx / distToPkt;
          const uy = dy / distToPkt;
          const gx = coin.x - ux * (COIN_RADIUS + STRIKER_RADIUS);
          const gy = coin.y - uy * (COIN_RADIUS + STRIKER_RADIUS);
          if (gy < BASELINE_AI_Y + 20) continue;
          const sx = Math.max(BASELINE_MIN_X, Math.min(BASELINE_MAX_X, gx - (gy - BASELINE_AI_Y) * ux * 0.35));
          const blocked = rayBlocked(sx, BASELINE_AI_Y, gx, gy, coin.id);
          const pathDist = Math.hypot(gx - sx, gy - BASELINE_AI_Y) + distToPkt;
          const score = val * diffFactor - pathDist * 0.001 - (blocked ? 2.5 : 0) - (pkt.isBank ? 0.35 : 0) + 0.2;
          candidates.push({ sx, aimX: gx, aimY: gy, power: Math.min(0.95, Math.max(0.45, pathDist / 1100)), score });
        }
      }
      candidates.sort((a, b) => b.score - a.score);
      let chosen = candidates[0];
      if (s.difficulty === "easy" && candidates.length > 1 && Math.random() < 0.4) {
        chosen = candidates[Math.floor(Math.random() * Math.min(4, candidates.length))];
      }
      if (!chosen || chosen.score < -0.5) {
        const cCoin = targets.sort((a, b) => Math.hypot(a.x - 500, a.y - 500) - Math.hypot(b.x - 500, b.y - 500))[0] ?? { x: 500, y: 500 };
        chosen = { sx: 500, aimX: cCoin.x, aimY: cCoin.y, power: 0.6, score: 0 };
      }
      const degErr = s.difficulty === "easy" ? 12 : s.difficulty === "medium" ? 5 : 1.5;
      const pwrErr = s.difficulty === "easy" ? 0.25 : s.difficulty === "medium" ? 0.12 : 0.04;
      const angle = Math.atan2(chosen.aimY - BASELINE_AI_Y, chosen.aimX - chosen.sx) + ((Math.random() * 2 - 1) * degErr * Math.PI) / 180;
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
      if (ny > -0.2) {
        ny = -0.2;
        const rem = Math.sqrt(1 - ny * ny);
        nx = nx >= 0 ? rem : -rem;
      }
      return { power, dirX: nx, dirY: ny };
    };

    const drawCoinDisc = (c: CanvasRenderingContext2D, x: number, y: number, r: number, type: PieceType, alpha = 1) => {
      c.save();
      c.globalAlpha = alpha;
      c.beginPath();
      c.arc(x, y, r, 0, Math.PI * 2);
      if (type === "white") {
        c.fillStyle = "#f4efe0"; c.fill();
        c.lineWidth = Math.max(1.5, r * 0.1); c.strokeStyle = "#b8ae96"; c.stroke();
        c.beginPath(); c.arc(x, y, r * 0.62, 0, Math.PI * 2); c.strokeStyle = "rgba(184,174,150,0.55)"; c.stroke();
      } else if (type === "black") {
        c.fillStyle = "#202428"; c.fill();
        c.lineWidth = Math.max(1.5, r * 0.1); c.strokeStyle = "#525860"; c.stroke();
        c.beginPath(); c.arc(x, y, r * 0.62, 0, Math.PI * 2); c.strokeStyle = "rgba(255,255,255,0.16)"; c.stroke();
      } else if (type === "queen") {
        c.fillStyle = "#d92b3a"; c.fill();
        c.lineWidth = Math.max(1.5, r * 0.1); c.strokeStyle = "#ffd60a"; c.stroke();
        c.beginPath(); c.arc(x, y, r * 0.5, 0, Math.PI * 2); c.strokeStyle = "rgba(255,214,10,0.65)"; c.stroke();
      } else {
        const g = c.createRadialGradient(x - r * 0.2, y - r * 0.2, 2, x, y, r);
        g.addColorStop(0, "#fffdf5"); g.addColorStop(0.7, "#f0d47a"); g.addColorStop(1, "#b8872c");
        c.fillStyle = g; c.fill();
        c.lineWidth = 2.5; c.strokeStyle = "#5a3a12"; c.stroke();
        c.beginPath(); c.arc(x, y, r * 0.45, 0, Math.PI * 2); c.strokeStyle = "#b3202a"; c.lineWidth = 2; c.stroke();
      }
      c.restore();
    };

    const computeAimPreview = (sx: number, sy: number, dx: number, dy: number) => {
      let closestT = 1600;
      let hitWall: "x" | "y" | null = null;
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
          if (t > 0 && t < closestT) { closestT = t; hitWall = null; }
        }
      }
      const hx = sx + dx * closestT;
      const hy = sy + dy * closestT;
      const pts = [{ x: sx, y: sy }, { x: hx, y: hy }];
      if (hitWall) {
        pts.push({ x: hx + (hitWall === "x" ? -dx : dx) * 220, y: hy + (hitWall === "y" ? -dy : dy) * 220 });
      }
      return pts;
    };

    const render = () => {
      const L = layoutRef.current;
      const s = stateRef.current;
      const W = L.width;
      const H = L.height;
      ctx.save();
      ctx.scale(L.dpr, L.dpr);

      const pat = ctx.createPattern(feltCanvas, "repeat");
      ctx.fillStyle = pat || "#0f3d24";
      ctx.fillRect(0, 0, W, H);
      const vig = ctx.createRadialGradient(W / 2, H * 0.45, W * 0.2, W / 2, H * 0.5, H * 0.75);
      vig.addColorStop(0, "rgba(0,0,0,0)");
      vig.addColorStop(1, "rgba(0,0,0,0.52)");
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, W, H);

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
      ctx.fillStyle = "#f5e6b8"; ctx.shadowColor = "rgba(0,0,0,0.75)"; ctx.shadowBlur = 4;
      ctx.font = "700 17px Oswald, sans-serif"; ctx.textAlign = "left";
      ctx.fillText("DELHI LOUNGE", bx + 14, by + 20);
      ctx.shadowBlur = 0; ctx.strokeStyle = "#e8c36a"; ctx.lineWidth = 1.5;
      const mx = bx + bw - 34; const my = by + 28;
      ctx.beginPath();
      ctx.moveTo(mx, my); ctx.lineTo(mx, my - 11);
      ctx.moveTo(mx + 20, my); ctx.lineTo(mx + 20, my - 11);
      ctx.moveTo(mx + 4, my); ctx.lineTo(mx + 4, my - 9);
      ctx.arc(mx + 10, my - 9, 6, Math.PI, 0);
      ctx.lineTo(mx + 16, my);
      ctx.moveTo(mx + 10, my - 15); ctx.lineTo(mx + 10, my - 19);
      ctx.stroke();
      ctx.restore();

      const pb = L.pauseBtn;
      ctx.fillStyle = "#ff8a1f";
      ctx.beginPath();
      ctx.roundRect(pb.x + 12, pb.y + 10, 7, 24, 3);
      ctx.roundRect(pb.x + 25, pb.y + 10, 7, 24, 3);
      ctx.fill();

      const panelY = topY + 66;
      const drawPanel = (label: string, px: number, borderCol: string, coinType: PieceType, count: number, hasQueen: boolean) => {
        ctx.fillStyle = "#d9eadf"; ctx.font = "700 13px Oswald, sans-serif"; ctx.textAlign = "center";
        ctx.fillText(label, px + 36, panelY + 8);
        ctx.fillStyle = "#19261e"; ctx.strokeStyle = borderCol; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.roundRect(px, panelY + 18, 72, 72, 12); ctx.fill(); ctx.stroke();
        ctx.strokeStyle = "#e8c36a"; ctx.lineWidth = 1.5; ctx.strokeRect(px + 3, panelY + 21, 66, 66);
        ctx.fillStyle = "#6c7a72";
        ctx.beginPath(); ctx.arc(px + 36, panelY + 44, 12, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(px + 36, panelY + 82, 20, Math.PI, 0); ctx.fill();
        drawCoinDisc(ctx, px + 22, panelY + 106, 9, coinType);
        ctx.fillStyle = "#f5e6b8"; ctx.font = "700 18px Oswald, sans-serif"; ctx.textAlign = "left";
        ctx.fillText(String(count) + (hasQueen ? " +Q" : ""), px + 36, panelY + 107);
        for (let i = 0; i < Math.min(9, count); i++) {
          drawCoinDisc(ctx, px + 8 + (i % 5) * 13, panelY + 122 + Math.floor(i / 5) * 12, 4.5, coinType);
        }
      };
      drawPanel("YOU", 18, "#b3202a", s.humanColor, s.humanCoins, s.humanQueen);
      drawPanel("OPPONENT", W - 90, "#1e4fb3", s.aiColor, s.aiCoins, s.aiQueen);

      ctx.fillStyle = "#ffd60a"; ctx.strokeStyle = "#a37810"; ctx.lineWidth = 1.5;
      for (let st = 0; st < 3; st++) {
        ctx.beginPath(); ctx.ellipse(W / 2, panelY + 46 - st * 5, 14, 5, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
      ctx.fillStyle = "#f5e6b8"; ctx.font = "700 28px Oswald, sans-serif"; ctx.textAlign = "center";
      ctx.fillText(String(s.pot), W / 2, panelY + 76);

      const bx0 = L.boardX; const by0 = L.boardY; const bs = L.boardSize; const ft = L.frameThick;
      ctx.fillStyle = "#4a2a14";
      ctx.beginPath(); ctx.roundRect(bx0 - ft, by0 - ft, bs + ft * 2, bs + ft * 2, 16); ctx.fill();
      ctx.strokeStyle = "#6e4222"; ctx.lineWidth = 2; ctx.strokeRect(bx0 - 1, by0 - 1, bs + 2, bs + 2);

      ctx.save();
      ctx.translate(bx0, by0);
      ctx.scale(L.scale, L.scale);
      ctx.drawImage(woodCanvas, 0, 0, 1000, 1000);

      ctx.save();
      ctx.globalAlpha = 0.35; ctx.strokeStyle = "#3a1e0a"; ctx.fillStyle = "#3a1e0a"; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(500, 500, 110, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(500, 500, 24, 0, Math.PI * 2); ctx.stroke();
      for (const byLine of [160, 840]) {
        ctx.beginPath(); ctx.moveTo(170, byLine - 18); ctx.lineTo(830, byLine - 18);
        ctx.moveTo(170, byLine + 18); ctx.lineTo(830, byLine + 18); ctx.stroke();
        for (const ex of [170, 830]) {
          ctx.beginPath(); ctx.arc(ex, byLine, 16, 0, Math.PI * 2); ctx.stroke();
          ctx.beginPath(); ctx.arc(ex, byLine, 6, 0, Math.PI * 2); ctx.fill();
        }
      }
      for (const [ax1, ay1, ax2, ay2] of [[160, 160, 310, 310], [840, 160, 690, 310], [160, 840, 310, 690], [840, 840, 690, 690]]) {
        ctx.beginPath(); ctx.moveTo(ax2!, ay2!); ctx.lineTo(ax1!, ay1!); ctx.stroke();
      }
      ctx.restore();

      if (s.turn === "human" && s.phase === "AIM") {
        ctx.save();
        ctx.strokeStyle = "rgba(255, 214, 10, 0.35)"; ctx.lineWidth = 10; ctx.lineCap = "round";
        ctx.beginPath(); ctx.moveTo(170, BASELINE_HUMAN_Y); ctx.lineTo(830, BASELINE_HUMAN_Y); ctx.stroke();
        ctx.restore();
      }

      for (const pkt of POCKETS) {
        ctx.fillStyle = "#0e0e0e"; ctx.beginPath(); ctx.arc(pkt.x, pkt.y, POCKET_RADIUS, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = "#1f7a46"; ctx.lineWidth = 10; ctx.stroke();
      }

      for (const pk of s.pocketing) {
        const t = Math.min(1, pk.t / 0.3);
        drawCoinDisc(ctx, pk.x + (pk.tx - pk.x) * t, pk.y + (pk.ty - pk.y) * t, pk.r * (1 - t), pk.type, 1 - t);
      }

      const aim = getAimData();
      const striker = getStriker();
      if (aim && striker && aim.power >= 0.08) {
        const col = aim.power < 0.4 ? "#4cd964" : aim.power < 0.75 ? "#ffd60a" : "#ff3b30";
        const pts = computeAimPreview(striker.x, striker.y, aim.dirX, aim.dirY);
        ctx.save();
        ctx.strokeStyle = col; ctx.lineWidth = 4 + aim.power * 3; ctx.setLineDash([14, 10]);
        ctx.beginPath(); ctx.moveTo(pts[0]!.x, pts[0]!.y);
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i]!.x, pts[i]!.y);
        ctx.stroke(); ctx.setLineDash([]);
        ctx.strokeStyle = "rgba(255,255,255,0.4)"; ctx.lineWidth = 5;
        ctx.beginPath(); ctx.moveTo(inputRef.current.currX, inputRef.current.currY); ctx.lineTo(striker.x, striker.y); ctx.stroke();
        ctx.fillStyle = "rgba(0,0,0,0.6)"; ctx.fillRect(830, 935, 130, 18);
        ctx.fillStyle = col; ctx.fillRect(833, 938, 124 * aim.power, 12);
        ctx.fillStyle = "#fff"; ctx.font = "700 18px Oswald, sans-serif"; ctx.textAlign = "center";
        ctx.fillText("POWER", 895, 974);
        ctx.restore();
      }

      for (const p of s.pieces) {
        if (p.alive) drawCoinDisc(ctx, p.x, p.y, p.r, p.type);
      }

      if (s.handHintVisible && striker && s.turn === "human" && s.phase === "AIM") {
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
        ctx.font = "700 34px Oswald, sans-serif"; ctx.textAlign = "center";
        ctx.fillText("DRAG THE STRIKER TO AIM AND", 500, 210);
        ctx.fillText("CHOOSE THE POWER OF YOUR STRIKE", 500, 255);
        ctx.restore();
      }

      if (s.bannerTimer > 0 || s.screen === "GAMEOVER") {
        ctx.save();
        ctx.fillStyle = "rgba(0,0,0,0.72)"; ctx.beginPath(); ctx.roundRect(220, 420, 560, 140, 24); ctx.fill();
        ctx.fillStyle = s.bannerColor; ctx.font = "700 72px Oswald, sans-serif";
        ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.fillText(s.bannerText, 500, 475);
        if (s.screen === "GAMEOVER") {
          ctx.fillStyle = "#e8f2ec"; ctx.font = "600 26px Oswald, sans-serif";
          ctx.fillText("Tap Pause/Restart to play again", 500, 532);
        }
        ctx.restore();
      }
      ctx.restore();

      const tr = L.trayRect;
      ctx.fillStyle = "#165c36"; ctx.strokeStyle = "#4a2a14"; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.roundRect(tr.x, tr.y, tr.w, tr.h, 18); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#0b301c"; ctx.beginPath(); ctx.roundRect(tr.x + 12, tr.y + 10, tr.w - 24, tr.h - 20, 12); ctx.fill();
      if (s.phase === "AIM" && s.turn === "human") {
        drawCoinDisc(ctx, tr.x + tr.w / 2, tr.y + tr.h / 2, 16, "striker", 0.55);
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
      if (s.screen !== "PLAYING" || s.turn !== "human" || s.phase !== "AIM") return;
      const striker = getStriker();
      if (!striker || !striker.alive) return;

      inp.activePointerId = e.pointerId;
      canvas.setPointerCapture(e.pointerId);
      if (Math.hypot(pt.x - striker.x, pt.y - striker.y) <= 60) {
        inp.mode = "aim";
        inp.startX = pt.x; inp.startY = pt.y;
        inp.currX = pt.x; inp.currY = pt.y;
        s.handHintVisible = false;
      } else if (
        (pt.y >= 770 && pt.y <= 920 && pt.x >= 120 && pt.x <= 880) ||
        (pt.py >= L.trayRect.y && pt.py <= L.trayRect.y + L.trayRect.h)
      ) {
        inp.mode = "slide";
        striker.x = Math.max(BASELINE_MIN_X, Math.min(BASELINE_MAX_X, pt.x));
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
        const striker = getStriker();
        if (striker) striker.x = Math.max(BASELINE_MIN_X, Math.min(BASELINE_MAX_X, pt.x));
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

  // Draw Pause diagram when Pause overlay opens
  useEffect(() => {
    if (uiScreen !== "PAUSED") return;
    const dc = diagramRef.current;
    if (!dc) return;
    const dctx = dc.getContext("2d");
    if (!dctx) return;
    dctx.fillStyle = "#c98f4e";
    dctx.fillRect(0, 0, 300, 170);
    dctx.strokeStyle = "#4a2a14";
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
    dctx.strokeStyle = "#5a3a12";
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

            <div className="mb-1.5 text-xs tracking-wider text-[#b7d7c2] uppercase">Difficulty</div>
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

            <div className="mb-1.5 text-xs tracking-wider text-[#b7d7c2] uppercase">Your Coins</div>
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
              Play vs Computer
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
            <div className="mt-3 text-xs text-[#9ec4ac]">Tap and drag the striker to shoot</div>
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
              Drag the striker to aim, then release to shoot!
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
              <li><strong>Position:</strong> Slide along the bottom baseline to position your striker.</li>
              <li><strong>Aim &amp; Shoot:</strong> Pull back on the striker like a slingshot and release to strike.</li>
              <li><strong>Scoring:</strong> Pocket your own coins (+1) to keep your turn. Pocket the red Queen (+3) on the same shot as an own coin to claim it.</li>
              <li><strong>Fouls:</strong> Pocketing the striker or opponent coin returns one of your pocketed coins to the center.</li>
              <li><strong>Win:</strong> Pocket all 9 of your coins or reach 10 total points first!</li>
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
