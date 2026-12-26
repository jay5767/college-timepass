import { useEffect, useRef, useState } from "react";
import { HelpCircle } from "lucide-react";
import { HowToPlayModal } from "../../components/HowToPlayModal";
import type { GamePlayProps } from "../../registry/GameRegistry";
import { useSocket } from "../../context/SocketContext";

type CoinColor = "white" | "black";
type PieceType = "white" | "black" | "queen" | "striker";
type SeatSide = "bottom" | "top" | "left" | "right";
type SoundKind = "launch" | "click" | "wall" | "pocket" | "foul";
type CarromGameMode = "classic_1v1" | "point_1v1" | "team_2v2" | "ffa_4p" | "freestyle";

const MODE_LABELS: Record<CarromGameMode, string> = {
  classic_1v1: "CLASSIC 1V1",
  point_1v1: "POINT 1V1",
  team_2v2: "TEAM 2V2",
  ffa_4p: "FREE-FOR-ALL",
  freestyle: "FREESTYLE",
};

interface CarromSeatView {
  playerId: string;
  nickname: string;
  isBot: boolean;
  connected: boolean;
  side: SeatSide;
  coinColor: CoinColor | "any";
  teamId?: "A" | "B" | null;
  score: number;
  hasQueen: boolean;
}

interface CarromPieceView {
  id: number;
  type: PieceType;
  x: number;
  y: number;
  r: number;
}

interface LocalSimPiece extends CarromPieceView {
  vx: number;
  vy: number;
  targetX: number;
  targetY: number;
  mass: number;
  alive: boolean;
}

interface CarromView {
  gameMode?: CarromGameMode;
  playerFormat?: "1v1" | "2v2";
  isTeamMode?: boolean;
  isPointMode?: boolean;
  teamScores?: { A: number; B: number } | null;
  pendingQueenSeatIdx?: number | null;
  phase: "AIM" | "SIMULATING" | "AI_THINK" | "AI_SLIDE" | "GAMEOVER";
  turnSeq?: number;
  seats: CarromSeatView[];
  activeSeatIdx: number;
  pot: number;
  pieces: CarromPieceView[];
  bannerText: string;
  lastShot?: { seq: number; strikerX: number; strikerY: number; dirX: number; dirY: number; power: number } | null;
  lastSoundEvent: { kind: SoundKind; at: number } | null;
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

export function CarromPlay({ room }: GamePlayProps) {
  const { leaveRoom, sendGameAction } = useSocket();
  const gameView = room.gameView as CarromView | undefined;

  const [paused, setPaused] = useState(false);
  const [howToOpen, setHowToOpen] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const diagramRef = useRef<HTMLCanvasElement | null>(null);

  const viewRef = useRef<CarromView | undefined>(gameView);
  const selfIdRef = useRef<string>(room.selfId);
  selfIdRef.current = room.selfId;
  const pausedRef = useRef<boolean>(paused);
  const sendActionRef = useRef(sendGameAction);
  sendActionRef.current = sendGameAction;

  const simPiecesRef = useRef<Map<number, LocalSimPiece>>(new Map());
  const localSimActiveRef = useRef<boolean>(false);
  const shotTurnSeqRef = useRef<number | null>(null);
  const slidTurnSeqRef = useRef<number | null>(null);

  const uiRef = useRef({
    muted: false,
    firstShotDone: false,
    instructionAlpha: 1,
    handHintVisible: true,
    handTime: 0,
    lastSoundAt: 0,
    lastSlideSentAt: 0,
    localSlidePos: null as number | null,
    lastPhase: "AIM" as CarromView["phase"],
  });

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

  const playSound = (kind: SoundKind, intensity = 1) => {
    if (uiRef.current.muted) return;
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
      // Crisp acrylic striker snap + birch board resonance
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(420, now);
      osc.frequency.exponentialRampToValueAtTime(110, now + 0.065);
      g.gain.setValueAtTime(0.36, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
      osc.connect(g).connect(c.destination);
      osc.start(now);
      osc.stop(now + 0.075);

      const src = c.createBufferSource();
      src.buffer = noiseBufferRef.current;
      const bp = c.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = 2100;
      bp.Q.value = 1.9;
      const ng = c.createGain();
      ng.gain.setValueAtTime(0.22, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
      src.connect(bp).connect(ng).connect(c.destination);
      src.start(now);
    } else if (kind === "click") {
      // Authentic wooden carrom men clack (dual harmonic knock)
      const vol = Math.min(0.48, 0.16 * intensity);
      const osc1 = c.createOscillator();
      const g1 = c.createGain();
      osc1.type = "triangle";
      osc1.frequency.setValueAtTime(1750 + Math.random() * 280, now);
      osc1.frequency.exponentialRampToValueAtTime(520, now + 0.024);
      g1.gain.setValueAtTime(vol, now);
      g1.gain.exponentialRampToValueAtTime(0.001, now + 0.028);
      osc1.connect(g1).connect(c.destination);
      osc1.start(now);
      osc1.stop(now + 0.028);

      const osc2 = c.createOscillator();
      const g2 = c.createGain();
      osc2.type = "sine";
      osc2.frequency.setValueAtTime(780, now);
      osc2.frequency.exponentialRampToValueAtTime(240, now + 0.032);
      g2.gain.setValueAtTime(vol * 0.65, now);
      g2.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
      osc2.connect(g2).connect(c.destination);
      osc2.start(now);
      osc2.stop(now + 0.035);

      const src = c.createBufferSource();
      src.buffer = noiseBufferRef.current;
      const bp = c.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = 3100;
      bp.Q.value = 2.6;
      const ng = c.createGain();
      ng.gain.setValueAtTime(vol * 0.75, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.022);
      src.connect(bp).connect(ng).connect(c.destination);
      src.start(now);
    } else if (kind === "wall") {
      // Solid rosewood frame rebound thud
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(280, now);
      osc.frequency.exponentialRampToValueAtTime(78, now + 0.05);
      g.gain.setValueAtTime(Math.min(0.28, 0.11 * intensity), now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
      osc.connect(g).connect(c.destination);
      osc.start(now);
      osc.stop(now + 0.055);
    } else if (kind === "pocket") {
      // Deep felt-net drop + subtle double bounce
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(230, now);
      osc.frequency.exponentialRampToValueAtTime(68, now + 0.16);
      g.gain.setValueAtTime(0.32, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
      osc.connect(g).connect(c.destination);
      osc.start(now);
      osc.stop(now + 0.17);

      const osc2 = c.createOscillator();
      const g2 = c.createGain();
      osc2.type = "triangle";
      osc2.frequency.setValueAtTime(420, now + 0.045);
      osc2.frequency.exponentialRampToValueAtTime(160, now + 0.11);
      g2.gain.setValueAtTime(0.14, now + 0.045);
      g2.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      osc2.connect(g2).connect(c.destination);
      osc2.start(now + 0.045);
      osc2.stop(now + 0.12);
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

  useEffect(() => {
    selfIdRef.current = room.selfId;
  }, [room.selfId]);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  useEffect(() => {
    viewRef.current = gameView;
    if (!gameView) return;

    const seq = gameView.turnSeq ?? 0;

    // While server is still on the turn we already launched locally, keep local 120Hz sim uninterrupted
    if (shotTurnSeqRef.current !== null && seq === shotTurnSeqRef.current) {
      uiRef.current.firstShotDone = true;
      uiRef.current.localSlidePos = null;
      localSimActiveRef.current = true;
      if (gameView.lastSoundEvent && gameView.lastSoundEvent.at > uiRef.current.lastSoundAt) {
        uiRef.current.lastSoundAt = gameView.lastSoundEvent.at;
        if (gameView.lastSoundEvent.kind !== "launch") {
          playSound(gameView.lastSoundEvent.kind);
        }
      }
      return;
    }

    // Server has moved on from our shot turn (or this is a remote/AI turn)
    if (shotTurnSeqRef.current !== null && seq !== shotTurnSeqRef.current) {
      shotTurnSeqRef.current = null;
      slidTurnSeqRef.current = null;
    }

    if (gameView.phase === "SIMULATING") {
      uiRef.current.firstShotDone = true;
      uiRef.current.localSlidePos = null;
      if (gameView.lastShot && gameView.lastShot.seq !== shotTurnSeqRef.current) {
        const ls = gameView.lastShot;
        shotTurnSeqRef.current = ls.seq;
        localSimActiveRef.current = true;
        for (const p of simPiecesRef.current.values()) {
          if (p.type === "striker") {
            p.x = ls.strikerX;
            p.y = ls.strikerY;
            p.vx = ls.dirX * ls.power * MAX_LAUNCH_SPEED;
            p.vy = ls.dirY * ls.power * MAX_LAUNCH_SPEED;
            p.alive = true;
          }
        }
        return;
      }
    } else {
      localSimActiveRef.current = false;
    }

    if (gameView.lastSoundEvent && gameView.lastSoundEvent.at > uiRef.current.lastSoundAt) {
      uiRef.current.lastSoundAt = gameView.lastSoundEvent.at;
      playSound(gameView.lastSoundEvent.kind);
    }

    const nextIds = new Set(gameView.pieces.map((p) => p.id));
    for (const id of simPiecesRef.current.keys()) {
      if (!nextIds.has(id)) simPiecesRef.current.delete(id);
    }
    for (const p of gameView.pieces) {
      const cur = simPiecesRef.current.get(p.id);
      const mass = p.type === "striker" ? 2.2 : 1;
      if (!cur) {
        simPiecesRef.current.set(p.id, { ...p, vx: 0, vy: 0, targetX: p.x, targetY: p.y, mass, alive: true });
      } else if (gameView.phase !== "SIMULATING") {
        if (p.type === "striker" && slidTurnSeqRef.current !== null && seq === slidTurnSeqRef.current) {
          continue;
        }
        cur.x = p.x;
        cur.y = p.y;
        cur.targetX = p.x;
        cur.targetY = p.y;
        cur.vx = 0;
        cur.vy = 0;
        cur.alive = true;
      } else {
        cur.targetX = p.x;
        cur.targetY = p.y;
      }
    }
  }, [gameView]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) return;

    // Pre-render 4 carved 3D wooden piece sprites once for ultra-fast drawImage blitting
    const createPieceSprite = (type: PieceType, sizePx = 128) => {
      const c = document.createElement("canvas");
      c.width = sizePx;
      c.height = sizePx;
      const g = c.getContext("2d")!;
      const x = sizePx / 2;
      const y = sizePx / 2;
      const r = sizePx * 0.41;

      g.fillStyle = "rgba(0, 0, 0, 0.36)";
      g.beginPath();
      g.arc(x + r * 0.14, y + r * 0.18, r * 1.02, 0, Math.PI * 2);
      g.fill();

      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      if (type === "white") {
        const grad = g.createRadialGradient(x - r * 0.28, y - r * 0.28, r * 0.1, x, y, r);
        grad.addColorStop(0, "#fffdf5");
        grad.addColorStop(0.7, "#efe3c8");
        grad.addColorStop(1, "#cbb994");
        g.fillStyle = grad;
        g.fill();
        g.lineWidth = Math.max(2, r * 0.08);
        g.strokeStyle = "#9c8763";
        g.stroke();
        for (const s of [0.76, 0.54, 0.3]) {
          g.beginPath();
          g.arc(x, y, r * s, 0, Math.PI * 2);
          g.strokeStyle = "rgba(130, 105, 70, 0.35)";
          g.lineWidth = Math.max(1.5, r * 0.055);
          g.stroke();
        }
      } else if (type === "black") {
        const grad = g.createRadialGradient(x - r * 0.28, y - r * 0.28, r * 0.1, x, y, r);
        grad.addColorStop(0, "#4a4e54");
        grad.addColorStop(0.55, "#1f2226");
        grad.addColorStop(1, "#0d0e10");
        g.fillStyle = grad;
        g.fill();
        g.lineWidth = Math.max(2, r * 0.08);
        g.strokeStyle = "#08090a";
        g.stroke();
        for (const s of [0.76, 0.54, 0.3]) {
          g.beginPath();
          g.arc(x, y, r * s, 0, Math.PI * 2);
          g.strokeStyle = "rgba(255, 255, 255, 0.16)";
          g.lineWidth = Math.max(1.5, r * 0.055);
          g.stroke();
        }
      } else if (type === "queen") {
        const grad = g.createRadialGradient(x - r * 0.28, y - r * 0.28, r * 0.1, x, y, r);
        grad.addColorStop(0, "#ff5c6c");
        grad.addColorStop(0.65, "#c91d2e");
        grad.addColorStop(1, "#7d0b17");
        g.fillStyle = grad;
        g.fill();
        g.lineWidth = Math.max(2, r * 0.08);
        g.strokeStyle = "#5c0610";
        g.stroke();
        for (const s of [0.74, 0.48, 0.25]) {
          g.beginPath();
          g.arc(x, y, r * s, 0, Math.PI * 2);
          g.strokeStyle = "rgba(255, 215, 160, 0.4)";
          g.lineWidth = Math.max(1.5, r * 0.055);
          g.stroke();
        }
      } else {
        const grad = g.createRadialGradient(x - r * 0.25, y - r * 0.25, r * 0.1, x, y, r);
        grad.addColorStop(0, "#ffffff");
        grad.addColorStop(0.68, "#f3d882");
        grad.addColorStop(1, "#b88228");
        g.fillStyle = grad;
        g.fill();
        g.lineWidth = r * 0.09;
        g.strokeStyle = "#52330f";
        g.stroke();
        g.beginPath();
        g.arc(x, y, r * 0.65, 0, Math.PI * 2);
        g.strokeStyle = "#b3202a";
        g.lineWidth = r * 0.08;
        g.stroke();
        g.beginPath();
        g.arc(x, y, r * 0.32, 0, Math.PI * 2);
        g.fillStyle = "#b3202a";
        g.fill();
      }
      return c;
    };

    const sprites: Record<PieceType, HTMLCanvasElement> = {
      white: createPieceSprite("white"),
      black: createPieceSprite("black"),
      queen: createPieceSprite("queen"),
      striker: createPieceSprite("striker"),
    };

    const drawSpritePiece = (
      c: CanvasRenderingContext2D,
      x: number,
      y: number,
      r: number,
      type: PieceType | "any",
      alpha = 1
    ) => {
      if (type === "any") {
        c.save();
        if (alpha < 1) c.globalAlpha = alpha;
        c.beginPath();
        c.arc(x, y, r, -Math.PI / 2, Math.PI / 2);
        c.fillStyle = "#f2dfb8";
        c.fill();
        c.beginPath();
        c.arc(x, y, r, Math.PI / 2, (Math.PI * 3) / 2);
        c.fillStyle = "#262322";
        c.fill();
        c.beginPath();
        c.arc(x, y, r, 0, Math.PI * 2);
        c.strokeStyle = "#e8c36a";
        c.lineWidth = Math.max(1.5, r * 0.14);
        c.stroke();
        c.restore();
        return;
      }
      const sp = sprites[type];
      const box = r / 0.41;
      if (alpha < 1) {
        c.save();
        c.globalAlpha = alpha;
        c.drawImage(sp, x - box / 2, y - box / 2, box, box);
        c.restore();
      } else {
        c.drawImage(sp, x - box / 2, y - box / 2, box, box);
      }
    };

    // Felt texture + wood texture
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

    // Offscreen static backdrop+board cache (redrawn ONLY on resize!)
    const staticCache = document.createElement("canvas");
    const rebuildStaticCache = () => {
      const L = layoutRef.current;
      const W = L.width;
      const H = L.height;
      staticCache.width = Math.max(1, Math.floor(W * L.dpr));
      staticCache.height = Math.max(1, Math.floor(H * L.dpr));
      const sc = staticCache.getContext("2d")!;
      sc.scale(L.dpr, L.dpr);

      const pat = sc.createPattern(feltCanvas, "repeat");
      sc.fillStyle = pat || "#0e3821";
      sc.fillRect(0, 0, W, H);
      const vig = sc.createRadialGradient(W / 2, H * 0.45, W * 0.2, W / 2, H * 0.5, H * 0.75);
      vig.addColorStop(0, "rgba(0,0,0,0)");
      vig.addColorStop(1, "rgba(0,0,0,0.52)");
      sc.fillStyle = vig;
      sc.fillRect(0, 0, W, H);

      // Top bar static elements
      const topY = L.pauseBtn.y - 10;
      sc.fillStyle = "rgba(0,0,0,0.42)";
      sc.beginPath(); sc.roundRect(12, topY + 12, 66, 26, 13); sc.fill();
      sc.fillStyle = "#e8f2ec"; sc.font = "600 12px system-ui, sans-serif";
      sc.textAlign = "center"; sc.textBaseline = "middle";
      sc.fillText("Carrom", 45, topY + 25);

      const bw = 192; const bh = 38; const bx = W / 2 - bw / 2; const by = topY + 10;
      sc.save();
      sc.fillStyle = "#143d26"; sc.strokeStyle = "#e8c36a"; sc.lineWidth = 2;
      sc.beginPath(); sc.roundRect(bx, by, bw, bh, [16, 16, 8, 8]); sc.fill(); sc.stroke();
      sc.fillStyle = "#f5e6b8"; sc.font = "700 17px Oswald, sans-serif"; sc.textAlign = "left";
      sc.fillText("DELHI LOUNGE", bx + 14, by + 20);
      sc.strokeStyle = "#e8c36a"; sc.lineWidth = 1.5;
      const mx = bx + bw - 34; const my = by + 28;
      sc.beginPath();
      sc.moveTo(mx, my); sc.lineTo(mx, my - 11); sc.moveTo(mx + 20, my); sc.lineTo(mx + 20, my - 11);
      sc.moveTo(mx + 4, my); sc.lineTo(mx + 4, my - 9); sc.arc(mx + 10, my - 9, 6, Math.PI, 0);
      sc.lineTo(mx + 16, my); sc.moveTo(mx + 10, my - 15); sc.lineTo(mx + 10, my - 19);
      sc.stroke();
      sc.restore();

      const pb = L.pauseBtn;
      sc.fillStyle = "#ff8a1f";
      sc.beginPath(); sc.roundRect(pb.x + 12, pb.y + 10, 7, 24, 3); sc.roundRect(pb.x + 25, pb.y + 10, 7, 24, 3); sc.fill();

      // Walnut & Rosewood Tournament Frame
      const bx0 = L.boardX; const by0 = L.boardY; const bs = L.boardSize; const ft = L.frameThick;
      const frameGrad = sc.createLinearGradient(bx0 - ft, by0 - ft, bx0 + bs + ft, by0 + bs + ft);
      frameGrad.addColorStop(0, "#4a2210");
      frameGrad.addColorStop(0.5, "#331609");
      frameGrad.addColorStop(1, "#260f05");
      sc.fillStyle = frameGrad;
      sc.beginPath(); sc.roundRect(bx0 - ft, by0 - ft, bs + ft * 2, bs + ft * 2, 22); sc.fill();
      sc.strokeStyle = "#6c3a1d"; sc.lineWidth = 2.5;
      sc.beginPath(); sc.roundRect(bx0 - ft + 2, by0 - ft + 2, bs + ft * 2 - 4, bs + ft * 2 - 4, 20); sc.stroke();

      const capSize = ft * 1.95;
      sc.fillStyle = "#c98b55";
      sc.strokeStyle = "#5c2f14";
      sc.lineWidth = 1.5;
      for (const [cx, cy, rTL, rTR, rBR, rBL] of [
        [bx0 - ft, by0 - ft, 20, 4, 8, 4],
        [bx0 + bs + ft - capSize, by0 - ft, 4, 20, 4, 8],
        [bx0 - ft, by0 + bs + ft - capSize, 4, 8, 4, 20],
        [bx0 + bs + ft - capSize, by0 + bs + ft - capSize, 8, 4, 20, 4],
      ] as Array<[number, number, number, number, number, number]>) {
        sc.beginPath();
        sc.roundRect(cx, cy, capSize, capSize, [rTL, rTR, rBR, rBL]);
        sc.fill();
        sc.stroke();
      }

      // Inner birch wood playing surface + chalk sheen + ICF markings + pockets
      sc.save();
      sc.translate(bx0, by0);
      sc.scale(L.scale, L.scale);
      sc.drawImage(woodCanvas, 0, 0, 1000, 1000);

      // Subtle satin chalk-dust sheen near center
      const sheen = sc.createRadialGradient(500, 500, 40, 500, 500, 540);
      sheen.addColorStop(0, "rgba(255, 250, 235, 0.16)");
      sheen.addColorStop(1, "rgba(40, 20, 5, 0.14)");
      sc.fillStyle = sheen;
      sc.fillRect(0, 0, 1000, 1000);

      sc.strokeStyle = "rgba(30, 12, 2, 0.42)";
      sc.lineWidth = 16;
      sc.strokeRect(0, 0, 1000, 1000);

      sc.save();
      sc.globalAlpha = 0.72;
      sc.strokeStyle = "#3a1b0c";
      sc.lineWidth = 3;

      // Official ICF Outer Break Circle + Inner Queen Circle + 16-Point Mandala
      sc.beginPath(); sc.arc(500, 500, 114, 0, Math.PI * 2); sc.stroke();
      sc.beginPath(); sc.arc(500, 500, 98, 0, Math.PI * 2); sc.stroke();
      sc.beginPath();
      for (let i = 0; i < 16; i++) {
        const a = (i * Math.PI) / 8;
        const rad = i % 2 === 0 ? 96 : 40;
        const px = 500 + Math.cos(a) * rad;
        const py = 500 + Math.sin(a) * rad;
        if (i === 0) sc.moveTo(px, py);
        else sc.lineTo(px, py);
      }
      sc.closePath();
      sc.fillStyle = "rgba(92, 42, 18, 0.14)";
      sc.fill();
      sc.stroke();

      // Center Red Queen spot
      sc.beginPath(); sc.arc(500, 500, 26, 0, Math.PI * 2);
      sc.fillStyle = "rgba(184, 34, 42, 0.85)"; sc.fill();
      sc.strokeStyle = "#3a1b0c"; sc.lineWidth = 2.5; sc.stroke();

      const drawBaseline = (x1: number, y1: number, x2: number, y2: number, horiz: boolean) => {
        const off = 21;
        sc.strokeStyle = "#2b150a";
        sc.lineWidth = 3;
        sc.beginPath();
        if (horiz) {
          sc.moveTo(x1, y1 - off); sc.lineTo(x2, y2 - off);
          sc.moveTo(x1, y1 + off); sc.lineTo(x2, y2 + off);
        } else {
          sc.moveTo(x1 - off, y1); sc.lineTo(x2 - off, y2);
          sc.moveTo(x1 + off, y1); sc.lineTo(x2 + off, y2);
        }
        sc.stroke();
        for (const [ex, ey] of [[x1, y1], [x2, y2]] as Array<[number, number]>) {
          sc.beginPath(); sc.arc(ex, ey, 21, 0, Math.PI * 2);
          sc.fillStyle = "#c02b2b"; sc.fill();
          sc.strokeStyle = "#2b150a"; sc.lineWidth = 2.5; sc.stroke();
          sc.beginPath(); sc.arc(ex, ey, 14, 0, Math.PI * 2);
          sc.strokeStyle = "#f2dfb8"; sc.lineWidth = 1.5; sc.stroke();
        }
      };
      drawBaseline(175, BASELINE_OFFSET, 825, BASELINE_OFFSET, true);
      drawBaseline(175, 1000 - BASELINE_OFFSET, 825, 1000 - BASELINE_OFFSET, true);
      drawBaseline(BASELINE_OFFSET, 175, BASELINE_OFFSET, 825, false);
      drawBaseline(1000 - BASELINE_OFFSET, 175, 1000 - BASELINE_OFFSET, 825, false);

      for (const [sx, sy, ex, ey] of [
        [315, 315, 125, 125],
        [685, 315, 875, 125],
        [315, 685, 125, 875],
        [685, 685, 875, 875],
      ] as Array<[number, number, number, number]>) {
        sc.beginPath(); sc.moveTo(sx, sy); sc.lineTo(ex, ey); sc.stroke();
        const ang = Math.atan2(ey - sy, ex - sx);
        sc.beginPath(); sc.arc(sx, sy, 36, ang + 0.5, ang + Math.PI * 2 - 0.5); sc.stroke();
        sc.beginPath();
        sc.moveTo(ex, ey); sc.lineTo(ex - Math.cos(ang - 0.45) * 20, ey - Math.sin(ang - 0.45) * 20);
        sc.moveTo(ex, ey); sc.lineTo(ex - Math.cos(ang + 0.45) * 20, ey - Math.sin(ang + 0.45) * 20);
        sc.stroke();
      }
      sc.restore();

      for (const pkt of POCKETS) {
        sc.save();
        sc.beginPath(); sc.arc(pkt.x, pkt.y, POCKET_RADIUS, 0, Math.PI * 2);
        sc.fillStyle = "#0b0b0b"; sc.fill();
        sc.clip();
        sc.strokeStyle = "rgba(180, 150, 110, 0.25)";
        sc.lineWidth = 2;
        for (let d = -60; d <= 60; d += 12) {
          sc.beginPath();
          sc.moveTo(pkt.x + d - 40, pkt.y - 40); sc.lineTo(pkt.x + d + 40, pkt.y + 40);
          sc.moveTo(pkt.x + d + 40, pkt.y - 40); sc.lineTo(pkt.x + d - 40, pkt.y + 40);
          sc.stroke();
        }
        sc.restore();
        sc.beginPath(); sc.arc(pkt.x, pkt.y, POCKET_RADIUS, 0, Math.PI * 2);
        sc.strokeStyle = "#261207"; sc.lineWidth = 7; sc.stroke();
      }
      sc.restore();

      // Striker tray static base
      const tr = L.trayRect;
      sc.fillStyle = "#165c36"; sc.strokeStyle = "#4a2a14"; sc.lineWidth = 4;
      sc.beginPath(); sc.roundRect(tr.x, tr.y, tr.w, tr.h, 18); sc.fill(); sc.stroke();
      sc.fillStyle = "#0b301c"; sc.beginPath(); sc.roundRect(tr.x + 12, tr.y + 10, tr.w - 24, tr.h - 20, 12); sc.fill();
    };

    const computeLayout = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const canvasW = vw >= 640 ? Math.min(vw * 0.94, 680) : Math.min(vw, 460);
      const topReserve = 60 + 118;
      const bottomReserve = 92;
      const maxBoardCap = vw >= 640 ? 540 : 440;
      const totalBoardOuter = Math.min(
        canvasW * 0.92,
        Math.max(220, vh - topReserve - bottomReserve),
        maxBoardCap
      );
      const frameThick = Math.round(totalBoardOuter * 0.054);
      const innerBoard = totalBoardOuter - frameThick * 2;
      const L = layoutRef.current;
      L.width = canvasW;
      L.height = vh;
      L.dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.style.width = `${canvasW}px`;
      canvas.style.height = `${vh}px`;
      canvas.width = Math.floor(canvasW * L.dpr);
      canvas.height = Math.floor(vh * L.dpr);

      const contentHeight = topReserve + totalBoardOuter + 86;
      const topOffset = Math.max(0, (vh - contentHeight) * 0.35);
      L.frameThick = frameThick;
      L.boardSize = innerBoard;
      L.scale = innerBoard / LOGICAL_SIZE;
      L.boardX = (canvasW - innerBoard) / 2;
      L.boardY = topOffset + topReserve + frameThick;
      L.pauseBtn = { x: canvasW - 50, y: topOffset + 10, w: 44, h: 44 };
      L.soundBtn = {
        x: L.boardX + innerBoard + frameThick - 18,
        y: L.boardY + innerBoard + frameThick - 18,
        r: 20,
      };
      L.trayRect = {
        x: (canvasW - totalBoardOuter * 0.72) / 2,
        y: L.boardY + innerBoard + frameThick + 12,
        w: totalBoardOuter * 0.72,
        h: 60,
      };
      rebuildStaticCache();
    };

    const getActiveSeat = (): CarromSeatView | undefined => {
      const v = viewRef.current;
      return v?.seats[v.activeSeatIdx];
    };

    const isMyTurn = (): boolean => {
      const v = viewRef.current;
      const active = getActiveSeat();
      return Boolean(v && active && active.playerId === selfIdRef.current && v.phase === "AIM");
    };

    const getDisplayStriker = (): LocalSimPiece | undefined => {
      for (const p of simPiecesRef.current.values()) {
        if (p.type === "striker" && p.alive) return p;
      }
      return undefined;
    };

    const stepLocalPhysicsSubstep = (dt: number) => {
      const alive = Array.from(simPiecesRef.current.values()).filter((p) => p.alive);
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
        if (p.x - p.r < 0) { p.x = p.r; p.vx = Math.abs(p.vx) * 0.85; p.vy *= 0.97; }
        else if (p.x + p.r > LOGICAL_SIZE) { p.x = LOGICAL_SIZE - p.r; p.vx = -Math.abs(p.vx) * 0.85; p.vy *= 0.97; }
        if (p.y - p.r < 0) { p.y = p.r; p.vy = Math.abs(p.vy) * 0.85; p.vx *= 0.97; }
        else if (p.y + p.r > LOGICAL_SIZE) { p.y = LOGICAL_SIZE - p.r; p.vy = -Math.abs(p.vy) * 0.85; p.vx *= 0.97; }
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
            }
          }
        }
      }
      for (const p of alive) {
        for (const pkt of POCKETS) {
          if (Math.hypot(p.x - pkt.x, p.y - pkt.y) <= POCKET_RADIUS) {
            p.alive = false;
            p.vx = 0;
            p.vy = 0;
            break;
          }
        }
      }
    };

    const getAimData = () => {
      const striker = getDisplayStriker();
      const inp = inputRef.current;
      if (!striker || inp.mode !== "aim") return null;
      const dx = inp.startX - inp.currX;
      const dy = inp.startY - inp.currY;
      const rawDist = Math.hypot(dx, dy);
      const power = Math.min(MAX_PULL, rawDist) / MAX_PULL;
      if (rawDist < 1) return { power: 0, dirX: 0, dirY: -1 };
      let nx = dx / rawDist;
      let ny = dy / rawDist;
      const side = getActiveSeat()?.side ?? "bottom";
      if (side === "bottom" && ny > -0.18) { ny = -0.18; nx = Math.sign(nx || 1) * Math.sqrt(1 - ny * ny); }
      else if (side === "top" && ny < 0.18) { ny = 0.18; nx = Math.sign(nx || 1) * Math.sqrt(1 - ny * ny); }
      else if (side === "left" && nx < 0.18) { nx = 0.18; ny = Math.sign(ny || 1) * Math.sqrt(1 - nx * nx); }
      else if (side === "right" && nx > -0.18) { nx = -0.18; ny = Math.sign(ny || 1) * Math.sqrt(1 - nx * nx); }
      return { power, dirX: nx, dirY: ny };
    };

    const computeAimPreview = (sx: number, sy: number, dx: number, dy: number) => {
      let closestT = 1600;
      let hitWall: "x" | "y" | null = null;
      let hitPiece: LocalSimPiece | null = null;
      const r = STRIKER_RADIUS;
      if (dx < -0.001) { const t = (r - sx) / dx; if (t > 0 && t < closestT) { closestT = t; hitWall = "x"; } }
      else if (dx > 0.001) { const t = (1000 - r - sx) / dx; if (t > 0 && t < closestT) { closestT = t; hitWall = "x"; } }
      if (dy < -0.001) { const t = (r - sy) / dy; if (t > 0 && t < closestT) { closestT = t; hitWall = "y"; } }
      else if (dy > 0.001) { const t = (1000 - r - sy) / dy; if (t > 0 && t < closestT) { closestT = t; hitWall = "y"; } }
      for (const p of simPiecesRef.current.values()) {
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
      const v = viewRef.current;
      const ui = uiRef.current;
      const W = L.width;
      const topY = L.pauseBtn.y - 10;

      // 1. Blit pre-rendered board & felt in a single GPU copy
      ctx.drawImage(staticCache, 0, 0);

      ctx.save();
      ctx.scale(L.dpr, L.dpr);

      // 2. Active Mode + Team/Player scoreboard row
      const modeLabel = v?.gameMode ? MODE_LABELS[v.gameMode] : "CLASSIC 1V1";
      ctx.fillStyle = "rgba(232, 195, 106, 0.16)";
      ctx.strokeStyle = "rgba(232, 195, 106, 0.45)";
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.roundRect(12, topY + 42, 108, 20, 10); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#f5e6b8";
      ctx.font = "700 10px Oswald, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(modeLabel, 66, topY + 52);

      if (v?.isPointMode) {
        ctx.fillStyle = "rgba(0,0,0,0.36)";
        ctx.beginPath(); ctx.roundRect(W - 146, topY + 42, 134, 20, 10); ctx.fill();
        ctx.fillStyle = "#d9eadf";
        ctx.font = "600 10px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("BLK 10 · WHT 20 · Q 50", W - 79, topY + 52);
      } else if (v?.isTeamMode && v.teamScores) {
        ctx.fillStyle = "rgba(0,0,0,0.36)";
        ctx.beginPath(); ctx.roundRect(W - 146, topY + 42, 134, 20, 10); ctx.fill();
        ctx.fillStyle = "#f5e6b8";
        ctx.font = "700 11px Oswald, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(`TEAM A ${v.teamScores.A}  ·  TEAM B ${v.teamScores.B}`, W - 79, topY + 52);
      }

      const panelY = topY + 66;
      const seats = v?.seats ?? [];
      if (seats.length > 0) {
        const boxW = Math.min(120, (W - 24) / seats.length - 6);
        const startX = (W - seats.length * (boxW + 6)) / 2 + 3;
        seats.forEach((seat, idx) => {
          const px = startX + idx * (boxW + 6);
          const isTurn = idx === v?.activeSeatIdx && v?.phase !== "GAMEOVER";
          const isSelf = seat.playerId === selfIdRef.current;
          const baseName = isSelf ? "YOU" : seat.nickname.slice(0, 7).toUpperCase();
          const label = seat.teamId ? `${baseName} [${seat.teamId}]` : baseName;
          ctx.fillStyle = isTurn ? "rgba(232, 195, 106, 0.22)" : "rgba(0, 0, 0, 0.35)";
          ctx.strokeStyle = isTurn ? "#ffd60a" : isSelf ? "rgba(232, 195, 106, 0.55)" : "rgba(255, 255, 255, 0.18)";
          ctx.lineWidth = isTurn ? 2.5 : 1;
          ctx.beginPath(); ctx.roundRect(px, panelY, boxW, 86, 12); ctx.fill(); ctx.stroke();

          ctx.fillStyle = isTurn ? "#ffd60a" : "#d9eadf";
          ctx.font = "700 12px Oswald, sans-serif";
          ctx.textAlign = "center";
          ctx.fillText(label, px + boxW / 2, panelY + 14);

          drawSpritePiece(ctx, px + boxW / 2, panelY + 40, 13, seat.coinColor);
          ctx.fillStyle = "#f5e6b8";
          ctx.font = "700 17px Oswald, sans-serif";
          const unit = v?.isPointMode ? " pts" : "";
          ctx.fillText(`${seat.score}${unit}${seat.hasQueen ? " +Q" : ""}`, px + boxW / 2, panelY + 70);
        });
      }

      // 3. Board dynamic layer
      ctx.save();
      ctx.translate(L.boardX, L.boardY);
      ctx.scale(L.scale, L.scale);

      if (isMyTurn()) {
        const side = getActiveSeat()?.side ?? "bottom";
        ctx.strokeStyle = "rgba(255, 214, 10, 0.42)";
        ctx.lineWidth = 10;
        ctx.lineCap = "round";
        ctx.beginPath();
        if (side === "bottom") { ctx.moveTo(175, 1000 - BASELINE_OFFSET); ctx.lineTo(825, 1000 - BASELINE_OFFSET); }
        else if (side === "top") { ctx.moveTo(175, BASELINE_OFFSET); ctx.lineTo(825, BASELINE_OFFSET); }
        else if (side === "left") { ctx.moveTo(BASELINE_OFFSET, 175); ctx.lineTo(BASELINE_OFFSET, 825); }
        else { ctx.moveTo(1000 - BASELINE_OFFSET, 175); ctx.lineTo(1000 - BASELINE_OFFSET, 825); }
        ctx.stroke();
      }

      const aim = getAimData();
      const striker = getDisplayStriker();
      if (aim && striker && aim.power >= 0.08 && isMyTurn()) {
        const preview = computeAimPreview(striker.x, striker.y, aim.dirX, aim.dirY);
        const arrowLen = Math.max(48, aim.power * MAX_PULL);
        const ax = striker.x + aim.dirX * arrowLen;
        const ay = striker.y + aim.dirY * arrowLen;
        const pullDist = Math.min(MAX_PULL, Math.hypot(inputRef.current.currX - inputRef.current.startX, inputRef.current.currY - inputRef.current.startY));
        const pxHandle = striker.x - aim.dirX * pullDist;
        const pyHandle = striker.y - aim.dirY * pullDist;

        ctx.save();
        ctx.fillStyle = "rgba(0, 0, 0, 0.22)";
        ctx.beginPath();
        ctx.arc(striker.x, striker.y, MAX_PULL, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
        ctx.lineWidth = 2;
        ctx.stroke();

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

        ctx.strokeStyle = "rgba(255, 255, 255, 0.9)";
        ctx.lineWidth = 5;
        ctx.setLineDash([2, 13]);
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        for (let i = 1; i < preview.pts.length; i++) ctx.lineTo(preview.pts[i]!.x, preview.pts[i]!.y);
        ctx.stroke();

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

        const ang = Math.atan2(aim.dirY, aim.dirX);
        const shaftEndX = striker.x + aim.dirX * Math.max(16, arrowLen - 20);
        const shaftEndY = striker.y + aim.dirY * Math.max(16, arrowLen - 20);
        const grad = ctx.createLinearGradient(striker.x, striker.y, ax, ay);
        grad.addColorStop(0, "#fde047");
        grad.addColorStop(0.55, "#fb923c");
        grad.addColorStop(1, "#ef4444");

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

      for (const p of simPiecesRef.current.values()) {
        if (p.alive) drawSpritePiece(ctx, p.x, p.y, p.r, p.type);
      }

      if (ui.handHintVisible && striker && isMyTurn()) {
        const bob = Math.sin(ui.handTime * Math.PI * 2) * 8;
        const hx = striker.x + 12; const hy = striker.y + 42 + bob;
        ctx.save();
        ctx.fillStyle = "#e8b48a"; ctx.strokeStyle = "#4a2a14"; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.roundRect(hx - 14, hy, 28, 34, 12); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.roundRect(hx - 8, hy - 22, 14, 28, 7); ctx.fill(); ctx.stroke();
        ctx.restore();
      }

      if (ui.instructionAlpha > 0.01 && isMyTurn()) {
        ctx.save();
        ctx.globalAlpha = ui.instructionAlpha;
        ctx.fillStyle = "rgba(0,0,0,0.45)";
        ctx.beginPath(); ctx.roundRect(140, 192, 720, 96, 16); ctx.fill();
        ctx.fillStyle = "#fff";
        ctx.font = "700 32px Oswald, sans-serif"; ctx.textAlign = "center";
        ctx.fillText("DRAG THE STRIKER TO AIM AND", 500, 228);
        ctx.fillText("CHOOSE THE POWER OF YOUR STRIKE", 500, 270);
        ctx.restore();
      }

      if (v && (v.bannerText || v.phase === "GAMEOVER")) {
        ctx.save();
        ctx.fillStyle = "rgba(0,0,0,0.75)"; ctx.beginPath(); ctx.roundRect(210, 420, 580, 140, 24); ctx.fill();
        ctx.fillStyle = v.bannerText === "FOUL" ? "#ff3b30" : "#ffd60a";
        ctx.font = "700 62px Oswald, sans-serif";
        ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.fillText(v.bannerText || "GAME OVER", 500, 490);
        ctx.restore();
      }
      ctx.restore();

      // 4. Tray indicator
      const tr = L.trayRect;
      if (isMyTurn()) {
        drawSpritePiece(ctx, tr.x + tr.w / 2, tr.y + tr.h / 2, 16, "striker", 0.72);
      } else if (v && v.phase !== "GAMEOVER") {
        const active = getActiveSeat();
        ctx.fillStyle = "#d9eadf";
        ctx.font = "600 14px Oswald, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(`${active?.nickname ?? "OPPONENT"}'S TURN`, tr.x + tr.w / 2, tr.y + tr.h / 2);
      }

      // 5. Sound button
      const sb = L.soundBtn;
      ctx.fillStyle = "rgba(10,24,16,0.88)"; ctx.strokeStyle = "#e8c36a"; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(sb.x, sb.y, sb.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = "#fff"; ctx.strokeStyle = "#fff"; ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(sb.x - 8, sb.y - 3); ctx.lineTo(sb.x - 3, sb.y - 3);
      ctx.lineTo(sb.x + 3, sb.y - 8); ctx.lineTo(sb.x + 3, sb.y + 8);
      ctx.lineTo(sb.x - 3, sb.y + 3); ctx.lineTo(sb.x - 8, sb.y + 3); ctx.closePath(); ctx.fill();
      if (ui.muted) {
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

    const computeSlidePos = (ptX: number, ptY: number) => {
      const side = getActiveSeat()?.side ?? "bottom";
      const raw = side === "bottom" || side === "top" ? ptX : ptY;
      return Math.max(BASELINE_MIN, Math.min(BASELINE_MAX, raw));
    };

    const applyLocalSlide = (pos: number, forceSend = false) => {
      uiRef.current.localSlidePos = pos;
      slidTurnSeqRef.current = viewRef.current?.turnSeq ?? 0;
      const striker = getDisplayStriker();
      const side = getActiveSeat()?.side ?? "bottom";
      if (striker) {
        if (side === "bottom" || side === "top") striker.x = pos;
        else striker.y = pos;
      }
      const now = performance.now();
      if (forceSend || now - uiRef.current.lastSlideSentAt >= 80) {
        uiRef.current.lastSlideSentAt = now;
        void sendActionRef.current("slide", { pos });
      }
    };

    const isNearActiveBaseline = (ptX: number, ptY: number, ptPy: number) => {
      const L = layoutRef.current;
      if (ptPy >= L.trayRect.y && ptPy <= L.trayRect.y + L.trayRect.h) return true;
      const side = getActiveSeat()?.side ?? "bottom";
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

      if (Math.hypot(pt.px - L.soundBtn.x, pt.py - L.soundBtn.y) <= L.soundBtn.r + 6) {
        uiRef.current.muted = !uiRef.current.muted;
        return;
      }
      if (
        pt.px >= L.pauseBtn.x && pt.px <= L.pauseBtn.x + L.pauseBtn.w &&
        pt.py >= L.pauseBtn.y && pt.py <= L.pauseBtn.y + L.pauseBtn.h
      ) {
        setPaused(true);
        return;
      }
      if (pausedRef.current || !isMyTurn()) return;
      const striker = getDisplayStriker();
      if (!striker) return;

      inp.activePointerId = e.pointerId;
      try { canvas.setPointerCapture(e.pointerId); } catch {}
      if (Math.hypot(pt.x - striker.x, pt.y - striker.y) <= 78) {
        inp.mode = "aim";
        inp.startX = pt.x; inp.startY = pt.y;
        inp.currX = pt.x; inp.currY = pt.y;
        uiRef.current.handHintVisible = false;
      } else if (isNearActiveBaseline(pt.x, pt.y, pt.py)) {
        inp.mode = "slide";
        applyLocalSlide(computeSlidePos(pt.x, pt.y), true);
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
        applyLocalSlide(computeSlidePos(pt.x, pt.y), false);
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      const inp = inputRef.current;
      if (e.pointerId !== inp.activePointerId) return;
      if (inp.mode === "aim") {
        const aim = getAimData();
        const striker = getDisplayStriker();
        if (aim && striker && aim.power >= 0.08 && isMyTurn()) {
          uiRef.current.firstShotDone = true;
          uiRef.current.localSlidePos = null;
          // Immediate local predictive launch for 0ms latency!
          striker.vx = aim.dirX * aim.power * MAX_LAUNCH_SPEED;
          striker.vy = aim.dirY * aim.power * MAX_LAUNCH_SPEED;
          shotTurnSeqRef.current = viewRef.current?.turnSeq ?? 0;
          localSimActiveRef.current = true;
          playSound("launch");
          void sendActionRef.current("shoot", { dirX: aim.dirX, dirY: aim.dirY, power: aim.power });
        }
      } else if (inp.mode === "slide") {
        const pt = screenToBoard(e.clientX, e.clientY);
        applyLocalSlide(computeSlidePos(pt.x, pt.y), true);
        uiRef.current.localSlidePos = null;
      }
      try { canvas.releasePointerCapture(e.pointerId); } catch {}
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

    let lastTime = performance.now();
    let acc = 0;
    let rafId = 0;
    const loop = (now: number) => {
      const rawDt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
      const ui = uiRef.current;
      const v = viewRef.current;

      ui.handTime += rawDt;
      if (ui.firstShotDone && ui.instructionAlpha > 0) {
        ui.instructionAlpha = Math.max(0, ui.instructionAlpha - rawDt / 0.4);
      }

      if (localSimActiveRef.current) {
        acc += rawDt;
        while (acc >= FIXED_DT) {
          acc -= FIXED_DT;
          const striker = getDisplayStriker();
          const substeps = striker && Math.hypot(striker.vx, striker.vy) > 1500 ? 4 : 1;
          for (let sub = 0; sub < substeps; sub++) stepLocalPhysicsSubstep(FIXED_DT / substeps);
        }
      } else if (v && v.phase === "SIMULATING") {
        // Remote player's shot: smoothly interpolate toward server target
        const lerpAlpha = Math.min(1, rawDt * 22);
        for (const p of simPiecesRef.current.values()) {
          p.x += (p.targetX - p.x) * lerpAlpha;
          p.y += (p.targetY - p.y) * lerpAlpha;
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
    if (!paused) return;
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
  }, [paused]);

  const oswaldFont = { fontFamily: "'Oswald', 'Arial Narrow', sans-serif" };

  return (
    <div className="relative flex h-[100dvh] w-full items-center justify-center overflow-hidden bg-[#071f12] text-white select-none">
      <canvas ref={canvasRef} className="block max-h-full max-w-full touch-none" />

      <button
        type="button"
        onClick={() => setHowToOpen(true)}
        aria-label="How to Play"
        className="absolute top-3 right-3 z-10 inline-flex items-center justify-center w-11 h-11 rounded-xl border border-[#e8c36a]/50 bg-[#071f12]/80 text-[#f5e6b8] hover:bg-[#0d3520] backdrop-blur-sm shadow-lg transition"
      >
        <HelpCircle className="w-5 h-5" />
      </button>

      {paused && (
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
              onClick={() => setPaused(false)}
              className="w-full rounded-xl border-2 border-[#4cd964] bg-gradient-to-r from-[#a8e044] via-[#ffd60a] to-[#ffea61] py-3 text-xl font-bold text-[#14220f]"
              style={oswaldFont}
            >
              RESUME GAME
            </button>
            <button
              type="button"
              onClick={() => setHowToOpen(true)}
              className="mt-2 w-full rounded-xl border border-[#e8c36a]/50 bg-black/30 py-2.5 text-base font-semibold text-[#f5e6b8]"
              style={oswaldFont}
            >
              Help & Rules
            </button>
            <button
              type="button"
              onClick={() => void leaveRoom()}
              className="mt-2 w-full rounded-xl border border-[#e8c36a]/50 bg-black/30 py-2.5 text-base font-semibold text-[#f5e6b8]"
              style={oswaldFont}
            >
              Leave Match
            </button>
          </div>
        </div>
      )}

      <HowToPlayModal
        open={howToOpen}
        onClose={() => setHowToOpen(false)}
        gameName="Carrom"
        gameId="carrom"
        info={{
          summary:
            "Slide the striker along your baseline, pull back like a slingshot to aim and set power, and pocket all 9 of your coins plus the Queen!",
          steps: [
            "Slide along the bottom baseline to position your striker before each shot.",
            "Drag back on the striker to aim with the bounce-preview line and release to shoot.",
            "Pocket your own coins (+1) to keep your turn; pocket the red Queen (+3) on the same shot as an own coin to claim it.",
          ],
        }}
      />
    </div>
  );
}
