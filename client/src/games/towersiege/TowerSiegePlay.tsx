import { useEffect, useRef, useState } from "react";
import type { GamePlayProps } from "../../registry/GameRegistry";
import { useSocket } from "../../context/SocketContext";
import { SiegeAudio } from "./audio";
import { ParticlePool } from "./particles";
import {
  createSiegeSpriteAtlas,
  type BlockAssetId,
  type BlockMaterial,
  type CharAnim,
  type DecoType,
  type SiegeSpriteAtlas,
} from "./sprites";

type WeaponId = "basic" | "heavy" | "triple" | "blaster" | "bouncer" | "disruptor";
type PerfTier = "low" | "med" | "high";

interface SiegeSeatView {
  playerId: string;
  nickname: string;
  isBot: boolean;
  connected: boolean;
  hp: number;
  maxHp: number;
  x: number;
  y: number;
  vx: number;
  facing: 1 | -1;
  hit: boolean;
  inventory: Record<BlockAssetId, number>;
  decoInventory: Record<DecoType, number>;
  finishedBuild: boolean;
  cooldownMs: number;
  blockCount: number;
}

interface SiegeBlockView {
  id: number;
  o: 0 | 1;
  aId: BlockAssetId;
  m: BlockMaterial;
  x: number;
  y: number;
  a: number;
  w: number;
  h: number;
  rot: boolean;
  hp: number;
  maxHp: number;
  dis: boolean;
}

interface SiegeDecoView {
  id: number;
  o: 0 | 1;
  d: DecoType;
  x: number;
  y: number;
  w: number;
  h: number;
}

interface SiegeProjView {
  id: number;
  o: 0 | 1;
  w: WeaponId;
  x: number;
  y: number;
}

interface SiegeEventView {
  kind: "hit" | "explode" | "break" | "shatter" | "bounce" | "fire" | "charHit";
  x: number;
  y: number;
  material?: BlockMaterial;
  weapon?: WeaponId;
  radius?: number;
  at: number;
}

interface TowerSiegeView {
  phase: "BUILD" | "COMBAT" | "GAMEOVER";
  phaseTimeLeftMs: number;
  turnMode: "simultaneous" | "alternating";
  movementMode: "both" | "build_only" | "off";
  activeTurnIdx: 0 | 1;
  seats: [SiegeSeatView, SiegeSeatView];
  blocks: SiegeBlockView[];
  decos: SiegeDecoView[];
  projectiles: SiegeProjView[];
  events: SiegeEventView[];
}

const WORLD_W = 1600;
const WORLD_H = 760;
const GROUND_Y = 680;

const CHAR_BANDS = [
  { name: "Prince", sx: 0.0, sw: 0.17 },
  { name: "Mage", sx: 0.16, sw: 0.16 },
  { name: "Striker", sx: 0.31, sw: 0.21 },
  { name: "Twintail", sx: 0.5, sw: 0.17 },
  { name: "Detective", sx: 0.65, sw: 0.17 },
  { name: "Ribbon", sx: 0.8, sw: 0.2 },
] as const;

const BLOCK_CATALOG: Array<{ id: BlockAssetId; label: string; mat: BlockMaterial; w: number; h: number; color: string }> = [
  { id: "wood_crate_braced", label: "Crate", mat: "wood", w: 48, h: 48, color: "#b57642" },
  { id: "wood_plank_vertical", label: "Plank", mat: "wood", w: 24, h: 64, color: "#b57642" },
  { id: "wood_beam_long", label: "Beam", mat: "wood", w: 96, h: 24, color: "#b57642" },
  { id: "wood_frame_post", label: "Frame", mat: "wood", w: 32, h: 80, color: "#9c6234" },
  { id: "wood_truss", label: "Truss", mat: "wood", w: 96, h: 32, color: "#9c6234" },
  { id: "brick_wall_large", label: "Brick L", mat: "brick", w: 64, h: 48, color: "#b93829" },
  { id: "brick_small", label: "Brick S", mat: "brick", w: 32, h: 32, color: "#b93829" },
  { id: "concrete_slab", label: "Slab", mat: "concrete", w: 80, h: 32, color: "#94a3b8" },
  { id: "concrete_slab_cracked", label: "Cracked", mat: "concrete", w: 80, h: 32, color: "#64748b" },
  { id: "concrete_block_window", label: "Window", mat: "concrete", w: 48, h: 48, color: "#94a3b8" },
  { id: "concrete_cinder_block", label: "Cinder", mat: "concrete", w: 48, h: 32, color: "#64748b" },
  { id: "stone_wall", label: "Wall", mat: "stone", w: 64, h: 48, color: "#788596" },
  { id: "stone_ramp_wedge", label: "Wedge", mat: "stone", w: 48, h: 48, color: "#64748b" },
  { id: "stone_arch", label: "Arch", mat: "stone", w: 64, h: 48, color: "#788596" },
  { id: "stone_column", label: "Column", mat: "stone", w: 32, h: 80, color: "#788596" },
  { id: "steel_base_plate", label: "Base", mat: "steel", w: 96, h: 24, color: "#334155" },
  { id: "steel_frame_narrow", label: "Frame N", mat: "steel", w: 32, h: 80, color: "#475569" },
  { id: "steel_frame_braced", label: "Braced", mat: "steel", w: 48, h: 64, color: "#475569" },
  { id: "steel_plate_riveted", label: "Riveted", mat: "steel", w: 64, h: 48, color: "#334155" },
  { id: "steel_corrugated_sheet", label: "Sheet", mat: "steel", w: 64, h: 32, color: "#475569" },
  { id: "glass_pane_large", label: "Glass L", mat: "glass", w: 32, h: 64, color: "#7dd3fc" },
  { id: "glass_pane_small", label: "Glass S", mat: "glass", w: 32, h: 32, color: "#7dd3fc" },
];

const MAT_TABS: Array<{ id: BlockMaterial | "deco"; label: string }> = [
  { id: "wood", label: "Wood" },
  { id: "brick", label: "Brick" },
  { id: "concrete", label: "Concrete" },
  { id: "stone", label: "Stone" },
  { id: "steel", label: "Steel" },
  { id: "glass", label: "Glass" },
  { id: "deco", label: "Deco" },
];

const DECO_META: Array<{ id: DecoType; label: string }> = [
  { id: "lantern", label: "Lantern" },
  { id: "flag", label: "Banner" },
  { id: "crate", label: "Crate" },
  { id: "barrel", label: "Barrel" },
];

const WEAPON_META: Array<{ id: WeaponId; label: string; color: string }> = [
  { id: "basic", label: "Basic", color: "#fbbf24" },
  { id: "heavy", label: "Cannon", color: "#ef4444" },
  { id: "triple", label: "Triple", color: "#fb923c" },
  { id: "blaster", label: "Blaster", color: "#38bdf8" },
  { id: "bouncer", label: "Bouncer", color: "#4ade80" },
  { id: "disruptor", label: "Disruptor", color: "#c084fc" },
];

export function TowerSiegePlay({ room }: GamePlayProps) {
  const { leaveRoom, sendGameAction } = useSocket();
  const view = room.gameView as TowerSiegeView | undefined;

  const isPhone = typeof window !== "undefined" && window.innerWidth < 768;
  const [perfTier, setPerfTier] = useState<PerfTier>(isPhone ? "med" : "high");
  const [debugFps, setDebugFps] = useState(false);
  const [fpsDisplay, setFpsDisplay] = useState(60);

  const [activeTab, setActiveTab] = useState<BlockMaterial | "deco">("wood");
  const [selectedAsset, setSelectedAsset] = useState<BlockAssetId>("wood_crate_braced");
  const [selectedDeco, setSelectedDeco] = useState<DecoType | null>(null);
  const [rotated, setRotated] = useState(false);
  const [removeMode, setRemoveMode] = useState(false);
  const [selectedWeapon, setSelectedWeapon] = useState<WeaponId>("basic");
  const [muted, setMuted] = useState(false);
  const [charIds, setCharIds] = useState<[number, number]>([2, 5]);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const atlasRef = useRef<SiegeSpriteAtlas | null>(null);
  const charImgRef = useRef<HTMLImageElement | null>(null);
  const audioRef = useRef<SiegeAudio>(new SiegeAudio());
  const poolRef = useRef<ParticlePool>(new ParticlePool(isPhone ? 90 : 150));
  const viewRef = useRef<TowerSiegeView | undefined>(view);
  const sendRef = useRef(sendGameAction);
  sendRef.current = sendGameAction;

  const lastEventAtRef = useRef(0);
  const trailsRef = useRef<Map<number, Array<{ x: number; y: number }>>>(new Map());
  const interpBlocksRef = useRef<Map<number, { x: number; y: number; a: number }>>(new Map());
  const interpCharsRef = useRef<[{ x: number; y: number }, { x: number; y: number }]>([
    { x: 200, y: 628 },
    { x: 1400, y: 628 },
  ]);

  const mySeatIdx: 0 | 1 = view && view.seats[1]?.playerId === room.selfId ? 1 : 0;

  const toolRef = useRef({
    mySeatIdx,
    selectedAsset,
    selectedDeco,
    rotated,
    removeMode,
    selectedWeapon,
    perfTier,
    debugFps,
    charIds,
    hoverX: 0,
    hoverY: 0,
    hoverActive: false,
    aiming: false,
    aimX: 0,
    aimY: 0,
  });

  toolRef.current.mySeatIdx = mySeatIdx;
  toolRef.current.selectedAsset = selectedAsset;
  toolRef.current.selectedDeco = selectedDeco;
  toolRef.current.rotated = rotated;
  toolRef.current.removeMode = removeMode;
  toolRef.current.selectedWeapon = selectedWeapon;
  toolRef.current.perfTier = perfTier;
  toolRef.current.debugFps = debugFps;
  toolRef.current.charIds = charIds;

  const moveInputRef = useRef({ left: false, right: false, lastSentX: 0, lastSentAt: 0 });

  useEffect(() => {
    audioRef.current.muted = muted;
  }, [muted]);

  useEffect(() => {
    poolRef.current.setMaxActive(perfTier === "low" ? 45 : perfTier === "med" ? 90 : 150);
  }, [perfTier]);

  useEffect(() => {
    viewRef.current = view;
    if (!view) return;
    for (const ev of view.events) {
      if (ev.at <= lastEventAtRef.current) continue;
      lastEventAtRef.current = ev.at;
      if (ev.kind === "explode") {
        poolRef.current.spawnExplosion(ev.x, ev.y, ev.radius ?? 70);
        audioRef.current.play("explode");
      } else if (ev.kind === "break" || ev.kind === "shatter") {
        poolRef.current.spawnDebris(ev.x, ev.y, ev.material ?? "wood", ev.kind === "shatter" ? 12 : 8);
        audioRef.current.play(ev.kind === "shatter" ? "shatter" : "hit");
      } else if (ev.kind === "fire") {
        audioRef.current.play("fire");
      } else if (ev.kind === "bounce") {
        audioRef.current.play("bounce");
      } else if (ev.kind === "charHit") {
        poolRef.current.spawnExplosion(ev.x, ev.y, 45);
        audioRef.current.play("hit");
      }
    }
  }, [view]);

  const sendMove = (jump = false) => {
    const m = moveInputRef.current;
    const mx = (m.right ? 1 : 0) - (m.left ? 1 : 0);
    const now = performance.now();
    if (!jump && mx === m.lastSentX && now - m.lastSentAt < 120) return;
    m.lastSentX = mx;
    m.lastSentAt = now;
    void sendRef.current("move", { moveX: mx, jump });
  };

  // Keyboard controls: R rotate, 1-6 select weapon/tab, A/D/Arrows move, W/Up/Space jump
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "r" || e.key === "R") {
        setRotated((r) => !r);
        return;
      }
      if (e.key === "a" || e.key === "A" || e.key === "ArrowLeft") {
        moveInputRef.current.left = true;
        sendMove(false);
        return;
      }
      if (e.key === "d" || e.key === "D" || e.key === "ArrowRight") {
        moveInputRef.current.right = true;
        sendMove(false);
        return;
      }
      if (e.key === "w" || e.key === "W" || e.key === "ArrowUp" || e.key === " ") {
        sendMove(true);
        return;
      }
      const num = Number(e.key);
      if (num >= 1 && num <= 6) {
        const v = viewRef.current;
        if (!v || v.phase === "BUILD") {
          const tab = MAT_TABS[num - 1]!.id;
          setActiveTab(tab);
          if (tab !== "deco") {
            const first = BLOCK_CATALOG.find((b) => b.mat === tab);
            if (first) {
              setSelectedDeco(null);
              setRemoveMode(false);
              setSelectedAsset(first.id);
            }
          }
        } else {
          setSelectedWeapon(WEAPON_META[num - 1]!.id);
        }
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === "a" || e.key === "A" || e.key === "ArrowLeft") {
        moveInputRef.current.left = false;
        sendMove(false);
      } else if (e.key === "d" || e.key === "D" || e.key === "ArrowRight") {
        moveInputRef.current.right = false;
        sendMove(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) return;

    if (!atlasRef.current) atlasRef.current = createSiegeSpriteAtlas();
    const atlas = atlasRef.current;

    if (!charImgRef.current) {
      const img = new Image();
      img.src = "/towersiege-chars.jpg";
      charImgRef.current = img;
    }

    const toWorld = (clientX: number, clientY: number) => {
      const rect = canvas.getBoundingClientRect();
      const x = ((clientX - rect.left) / rect.width) * WORLD_W;
      const y = ((clientY - rect.top) / rect.height) * WORLD_H;
      return { x, y };
    };

    const onContextMenu = (e: MouseEvent) => e.preventDefault();

    const onPointerDown = (e: PointerEvent) => {
      const v = viewRef.current;
      if (!v || v.phase === "GAMEOVER") return;
      const pt = toWorld(e.clientX, e.clientY);
      const t = toolRef.current;

      if (v.phase === "BUILD") {
        if (v.seats[t.mySeatIdx]?.finishedBuild) return;
        if (e.button === 2 || t.removeMode) {
          audioRef.current.play("remove");
          void sendRef.current("remove_at", { x: pt.x, y: pt.y });
          return;
        }
        if (t.selectedDeco) {
          audioRef.current.play("place");
          void sendRef.current("place_deco", { deco: t.selectedDeco, x: pt.x, y: pt.y });
        } else {
          audioRef.current.play("place");
          void sendRef.current("place_block", {
            assetId: t.selectedAsset,
            x: pt.x,
            y: pt.y,
            rotated: t.rotated,
          });
        }
        return;
      }

      if (v.phase === "COMBAT") {
        if (v.turnMode === "alternating" && v.activeTurnIdx !== t.mySeatIdx) return;
        t.aiming = true;
        t.aimX = pt.x;
        t.aimY = pt.y;
        canvas.setPointerCapture(e.pointerId);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const pt = toWorld(e.clientX, e.clientY);
      const t = toolRef.current;
      t.hoverX = pt.x;
      t.hoverY = pt.y;
      t.hoverActive = true;
      if (t.aiming) {
        t.aimX = pt.x;
        t.aimY = pt.y;
      }
    };

    const onPointerUp = () => {
      const v = viewRef.current;
      const t = toolRef.current;
      if (!t.aiming) return;
      t.aiming = false;
      if (!v || v.phase !== "COMBAT") return;
      const ch = v.seats[t.mySeatIdx]!;
      const dx = t.aimX - ch.x;
      const dy = t.aimY - ch.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 20) return;
      const angle = Math.atan2(dy, dx);
      const power = Math.max(0.25, Math.min(1, dist / 420));
      void sendRef.current("fire_weapon", {
        weapon: t.selectedWeapon,
        angle,
        power,
      });
    };

    canvas.addEventListener("contextmenu", onContextMenu);
    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerup", onPointerUp);

    let last = performance.now();
    let fpsFrames = 0;
    let fpsLast = last;
    let raf = 0;

    const render = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      fpsFrames += 1;
      if (now - fpsLast >= 500) {
        setFpsDisplay(Math.round((fpsFrames * 1000) / (now - fpsLast)));
        fpsFrames = 0;
        fpsLast = now;
      }

      const v = viewRef.current;
      const t = toolRef.current;

      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(atlas.backdrop, 0, 0);

      if (v?.phase === "BUILD") {
        // Draw BOTH Player 1 (Red) and Player 2 (Blue) matching build-zone grids
        for (const [zi, zone] of [
          [0, { x: 64, w: 576 }],
          [1, { x: 960, w: 576 }],
        ] as const) {
          ctx.save();
          ctx.fillStyle = zi === 0 ? "rgba(220,38,38,0.08)" : "rgba(37,99,235,0.08)";
          ctx.fillRect(zone.x, 140, zone.w, GROUND_Y - 140);
          ctx.strokeStyle = "rgba(255,255,255,0.14)";
          ctx.lineWidth = 1;
          for (let gx = zone.x; gx <= zone.x + zone.w; gx += 32) {
            ctx.beginPath(); ctx.moveTo(gx, 140); ctx.lineTo(gx, GROUND_Y); ctx.stroke();
          }
          for (let gy = 140; gy <= GROUND_Y; gy += 32) {
            ctx.beginPath(); ctx.moveTo(zone.x, gy); ctx.lineTo(zone.x + zone.w, gy); ctx.stroke();
          }
          ctx.strokeStyle = zi === 0 ? "#ef4444" : "#3b82f6";
          ctx.lineWidth = zi === t.mySeatIdx ? 3 : 2;
          ctx.strokeRect(zone.x, 140, zone.w, GROUND_Y - 140);
          ctx.restore();
        }

        if (t.hoverActive && !v.seats[t.mySeatIdx]?.finishedBuild && !t.removeMode && !t.selectedDeco) {
          const meta = BLOCK_CATALOG.find((m) => m.id === t.selectedAsset)!;
          const bw = t.rotated ? meta.h : meta.w;
          const bh = t.rotated ? meta.w : meta.h;
          const gx = Math.round(t.hoverX / 16) * 16;
          const gy = Math.round(t.hoverY / 16) * 16;
          ctx.save();
          ctx.globalAlpha = 0.55;
          ctx.fillStyle = meta.color;
          ctx.fillRect(gx - bw / 2, gy - bh / 2, bw, bh);
          ctx.strokeStyle = "#fff";
          ctx.lineWidth = 2;
          ctx.strokeRect(gx - bw / 2, gy - bh / 2, bw, bh);
          ctx.restore();
        }
      }

      if (v) {
        // Decorative static sprites from single atlas
        for (const d of v.decos) {
          const rect = atlas.rects.get(`deco:${d.d}`);
          if (!rect) continue;
          ctx.drawImage(atlas.atlasCanvas, rect.sx, rect.sy, rect.sw, rect.sh, d.x - d.w / 2, d.y - d.h / 2, d.w, d.h);
        }

        // Interpolated blocks drawn from single sprite atlas
        const lerpAlpha = Math.min(1, dt * 24);
        const liveIds = new Set<number>();
        for (const b of v.blocks) {
          liveIds.add(b.id);
          let cur = interpBlocksRef.current.get(b.id);
          if (!cur) {
            cur = { x: b.x, y: b.y, a: b.a };
            interpBlocksRef.current.set(b.id, cur);
          } else {
            cur.x += (b.x - cur.x) * lerpAlpha;
            cur.y += (b.y - cur.y) * lerpAlpha;
            cur.a += (b.a - cur.a) * lerpAlpha;
          }

          const ratio = b.maxHp > 0 ? b.hp / b.maxHp : 1;
          const stage = ratio > 0.75 ? 0 : ratio > 0.5 ? 1 : ratio > 0.25 ? 2 : 3;
          const rect = atlas.rects.get(`${b.aId}:${stage}`);
          if (!rect) continue;

          ctx.save();
          const shakeX = b.dis ? (Math.random() - 0.5) * 4 : 0;
          const shakeY = b.dis ? (Math.random() - 0.5) * 4 : 0;
          ctx.translate(cur.x + shakeX, cur.y + shakeY);
          ctx.rotate(cur.a + (b.rot ? Math.PI / 2 : 0));
          ctx.drawImage(
            atlas.atlasCanvas,
            rect.sx,
            rect.sy,
            rect.sw,
            rect.sh,
            -rect.sw / 2,
            -rect.sh / 2,
            rect.sw,
            rect.sh
          );
          if (b.dis) {
            ctx.strokeStyle = "#c084fc";
            ctx.lineWidth = 2;
            ctx.strokeRect(-rect.sw / 2, -rect.sh / 2, rect.sw, rect.sh);
          }
          ctx.restore();
        }
        for (const id of interpBlocksRef.current.keys()) {
          if (!liveIds.has(id)) interpBlocksRef.current.delete(id);
        }

        // Animated Characters (uploaded anime lineup) + overhead HP bars
        const walkFrame = Math.floor(now / 160) % 2 === 0 ? "walk1" : "walk2";
        const charImg = charImgRef.current;
        const imgReady = Boolean(charImg && charImg.complete && charImg.naturalWidth > 0);

        for (const i of [0, 1] as const) {
          const seat = v.seats[i]!;
          const ic = interpCharsRef.current[i]!;
          ic.x += (seat.x - ic.x) * lerpAlpha;
          ic.y += (seat.y - ic.y) * lerpAlpha;

          const anim: CharAnim =
            seat.hp <= 0 ? "ko" : seat.hit ? "hit" : Math.abs(seat.vx) > 10 ? walkFrame : "idle";

          if (imgReady && charImg) {
            const band = CHAR_BANDS[t.charIds[i]!] ?? CHAR_BANDS[2];
            const sx = Math.floor(band.sx * charImg.naturalWidth);
            const sw = Math.floor(band.sw * charImg.naturalWidth);
            const sh = charImg.naturalHeight;
            const bobY = anim === "walk1" ? -4 : anim === "walk2" ? 3 : 0;

            ctx.save();
            ctx.translate(Math.round(ic.x), Math.round(ic.y + bobY));
            if (anim === "ko") {
              ctx.rotate(i === 0 ? -Math.PI / 2 : Math.PI / 2);
            } else if (i === 1) {
              ctx.scale(-1, 1);
            }
            // Team aura ring behind 2.5-block-tall character (64x108)
            ctx.fillStyle = seat.hit ? "rgba(255,255,255,0.85)" : i === 0 ? "rgba(239,68,68,0.32)" : "rgba(59,130,246,0.32)";
            ctx.beginPath();
            ctx.ellipse(0, 4, 34, 52, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.drawImage(charImg, sx, 0, sw, sh, -32, -54, 64, 108);
            if (seat.hit) {
              ctx.fillStyle = "rgba(255, 255, 255, 0.65)";
              ctx.fillRect(-32, -54, 64, 108);
            }
            ctx.restore();
          } else {
            const rect = atlas.rects.get(`char:${i}:${anim}`);
            if (rect) {
              ctx.drawImage(
                atlas.atlasCanvas,
                rect.sx,
                rect.sy,
                rect.sw,
                rect.sh,
                Math.round(ic.x - 32),
                Math.round(ic.y - 54),
                64,
                108
              );
            }
          }

          // Overhead HP bar matching character width (64px) with dark border
          const hpPct = Math.max(0, Math.min(1, seat.hp / seat.maxHp));
          ctx.fillStyle = "#0f172a";
          ctx.fillRect(Math.round(ic.x - 32), Math.round(ic.y - 68), 64, 10);
          ctx.strokeStyle = "#020617";
          ctx.lineWidth = 2;
          ctx.strokeRect(Math.round(ic.x - 32), Math.round(ic.y - 68), 64, 10);
          ctx.fillStyle = i === 0 ? "#ef4444" : "#3b82f6";
          ctx.fillRect(Math.round(ic.x - 30), Math.round(ic.y - 66), Math.round(60 * hpPct), 6);
        }

        // Projectiles & trails (capped by performance tier)
        const maxTrail = t.perfTier === "low" ? 4 : t.perfTier === "med" ? 8 : 12;
        const activeProjIds = new Set(v.projectiles.map((p) => p.id));
        for (const id of trailsRef.current.keys()) {
          if (!activeProjIds.has(id)) trailsRef.current.delete(id);
        }
        for (const p of v.projectiles) {
          let tr = trailsRef.current.get(p.id);
          if (!tr) {
            tr = [];
            trailsRef.current.set(p.id, tr);
          }
          tr.push({ x: p.x, y: p.y });
          while (tr.length > maxTrail) tr.shift();

          const wColor = WEAPON_META.find((w) => w.id === p.w)?.color ?? "#fbbf24";
          if (tr.length > 1) {
            ctx.save();
            ctx.strokeStyle = wColor;
            ctx.lineWidth = p.w === "heavy" ? 8 : 4;
            ctx.globalAlpha = 0.45;
            ctx.beginPath();
            ctx.moveTo(tr[0]!.x, tr[0]!.y);
            for (let k = 1; k < tr.length; k++) ctx.lineTo(tr[k]!.x, tr[k]!.y);
            ctx.stroke();
            ctx.restore();
          }

          ctx.fillStyle = wColor;
          ctx.strokeStyle = "#0f172a";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.w === "heavy" ? 13 : 8, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }

      if (v?.phase === "COMBAT" && t.aiming) {
        const ch = interpCharsRef.current[t.mySeatIdx]!;
        const dx = t.aimX - ch.x;
        const dy = t.aimY - ch.y;
        const dist = Math.hypot(dx, dy);
        const power = Math.max(0.25, Math.min(1, dist / 420));
        const ang = Math.atan2(dy, dx);

        ctx.save();
        ctx.strokeStyle = "#fde047";
        ctx.lineWidth = 3;
        ctx.setLineDash([8, 8]);
        ctx.beginPath();
        ctx.moveTo(ch.x, ch.y - 10);
        ctx.lineTo(ch.x + Math.cos(ang) * (power * 320), ch.y - 10 + Math.sin(ang) * (power * 320));
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = "#0f172a";
        ctx.fillRect(ch.x - 30, ch.y - 68, 60, 22);
        ctx.fillStyle = "#fde047";
        ctx.font = "bold 14px monospace";
        ctx.textAlign = "center";
        ctx.fillText(`${Math.round(power * 100)}%`, ch.x, ch.y - 52);
        ctx.restore();
      }

      poolRef.current.updateAndDraw(ctx, dt);

      if (t.debugFps && v) {
        ctx.fillStyle = "rgba(15,23,42,0.85)";
        ctx.fillRect(14, 14, 210, 56);
        ctx.strokeStyle = "#22c55e";
        ctx.lineWidth = 2;
        ctx.strokeRect(14, 14, 210, 56);
        ctx.fillStyle = "#4ade80";
        ctx.font = "bold 14px monospace";
        ctx.textAlign = "left";
        ctx.fillText(`FPS: ${fpsDisplay} | Tier: ${t.perfTier.toUpperCase()}`, 24, 36);
        ctx.fillText(`Bodies: ${v.blocks.length} | Particles: ${poolRef.current.getActiveCount()}`, 24, 56);
      }

      raf = requestAnimationFrame(render);
    };

    raf = requestAnimationFrame(render);
    return () => {
      cancelAnimationFrame(raf);
      canvas.removeEventListener("contextmenu", onContextMenu);
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
    };
  }, [fpsDisplay]);

  const p0 = view?.seats[0];
  const p1 = view?.seats[1];
  const mySeat = view?.seats[mySeatIdx];
  const secsLeft = Math.ceil((view?.phaseTimeLeftMs ?? 0) / 1000);
  const myTurnActive =
    view?.phase === "COMBAT" &&
    (view.turnMode === "simultaneous" || view.activeTurnIdx === mySeatIdx);
  const canMoveNow =
    view?.movementMode === "both" ||
    (view?.movementMode === "build_only" && view?.phase === "BUILD");

  const visibleBlocks = BLOCK_CATALOG.filter((b) => b.mat === activeTab);

  return (
    <div className="flex h-[100dvh] w-full flex-col bg-[#0f172a] text-white select-none">
      {/* Top Pixel-Art HUD */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b-4 border-[#334155] bg-[#1e293b] px-3 pb-1.5 pt-[max(env(safe-area-inset-top),6px)]">
        <div className="flex items-center gap-2 rounded border-2 border-[#ef4444] bg-[#0f172a] px-2 py-1">
          <button
            type="button"
            title="Tap to switch character"
            onClick={() => setCharIds(([c0, c1]) => [(c0 + 1) % CHAR_BANDS.length, c1])}
            className="h-7 w-7 overflow-hidden rounded border border-[#fca5a5] bg-[#dc2626] bg-cover bg-no-repeat"
            style={{
              backgroundImage: "url(/towersiege-chars.jpg)",
              backgroundPosition: `${CHAR_BANDS[charIds[0]]!.sx * 115}% 8%`,
              backgroundSize: "520% auto",
            }}
          />
          <div className="min-w-[84px]">
            <div className="flex items-center justify-between text-xs font-bold text-[#fca5a5]">
              <span>{p0?.nickname ?? "P1"}</span>
              <span>{p0?.hp ?? 100} HP</span>
            </div>
            <div className="mt-0.5 h-2 w-full overflow-hidden bg-[#334155]">
              <div className="h-full bg-[#ef4444] transition-all" style={{ width: `${Math.max(0, p0?.hp ?? 100)}%` }} />
            </div>
          </div>
        </div>

        <div className="flex flex-col items-center">
          <span className="rounded border-2 border-[#fbbf24] bg-[#0f172a] px-3 py-0.5 text-xs font-extrabold tracking-widest text-[#fde047]">
            {view?.phase === "BUILD"
              ? "BUILD PHASE"
              : view?.phase === "COMBAT"
                ? view.turnMode === "alternating"
                  ? myTurnActive
                    ? "YOUR TURN"
                    : "ENEMY TURN"
                  : "COMBAT PHASE"
                : "SIEGE OVER"}
          </span>
          <span className="font-mono text-sm font-bold text-white">{secsLeft}s</span>
        </div>

        <div className="flex items-center gap-1.5">
          <div className="flex items-center gap-2 rounded border-2 border-[#3b82f6] bg-[#0f172a] px-2 py-1">
            <div className="min-w-[92px]">
              <div className="flex items-center justify-between text-xs font-bold text-[#93c5fd]">
                <span>{p1?.nickname ?? "P2"}</span>
                <span>{p1?.hp ?? 100} HP</span>
              </div>
              <div className="mt-0.5 h-2 w-full overflow-hidden bg-[#334155]">
                <div className="h-full bg-[#3b82f6] transition-all" style={{ width: `${Math.max(0, p1?.hp ?? 100)}%` }} />
              </div>
            </div>
            <button
              type="button"
              title="Tap to switch character"
              onClick={() => setCharIds(([c0, c1]) => [c0, (c1 + 1) % CHAR_BANDS.length])}
              className="h-7 w-7 overflow-hidden rounded border border-[#93c5fd] bg-[#2563eb] bg-cover bg-no-repeat"
              style={{
                backgroundImage: "url(/towersiege-chars.jpg)",
                backgroundPosition: `${CHAR_BANDS[charIds[1]]!.sx * 115}% 8%`,
                backgroundSize: "520% auto",
              }}
            />
          </div>
          <button
            type="button"
            onClick={() => setPerfTier((t) => (t === "low" ? "med" : t === "med" ? "high" : "low"))}
            className="rounded border-2 border-[#475569] bg-[#0f172a] px-2 py-1 text-[11px] font-bold uppercase text-amber-300"
          >
            {perfTier}
          </button>
          <button
            type="button"
            onClick={() => setDebugFps((d) => !d)}
            className={`rounded border-2 px-2 py-1 text-[11px] font-bold ${
              debugFps ? "border-green-400 bg-green-950 text-green-300" : "border-[#475569] bg-[#0f172a]"
            }`}
          >
            FPS
          </button>
          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            className="rounded border-2 border-[#475569] bg-[#0f172a] px-2 py-1 text-[11px] font-bold"
          >
            {muted ? "Mute" : "SFX"}
          </button>
          <button
            type="button"
            onClick={() => void leaveRoom()}
            className="rounded border-2 border-[#475569] bg-[#0f172a] px-2 py-1 text-[11px] font-bold text-red-300"
          >
            Exit
          </button>
        </div>
      </div>

      {/* Main 2D Side-View Canvas */}
      <div className="relative flex flex-1 items-center justify-center overflow-hidden bg-[#020617]">
        <canvas
          ref={canvasRef}
          width={WORLD_W}
          height={WORLD_H}
          className="max-h-full max-w-full touch-none object-contain"
          style={{ imageRendering: "pixelated" }}
        />

        {/* On-Screen Touch Movement Controls when movement is enabled */}
        {canMoveNow && view?.phase !== "GAMEOVER" && (
          <div className="pointer-events-auto absolute bottom-3 left-3 flex items-center gap-1.5">
            <button
              type="button"
              onPointerDown={() => { moveInputRef.current.left = true; sendMove(false); }}
              onPointerUp={() => { moveInputRef.current.left = false; sendMove(false); }}
              onPointerLeave={() => { moveInputRef.current.left = false; sendMove(false); }}
              className="flex h-11 w-11 items-center justify-center rounded border-2 border-[#475569] bg-[#0f172a]/85 text-sm font-bold"
            >
              ◀
            </button>
            <button
              type="button"
              onPointerDown={() => sendMove(true)}
              className="flex h-11 w-11 items-center justify-center rounded border-2 border-[#475569] bg-[#0f172a]/85 text-sm font-bold"
            >
              ▲
            </button>
            <button
              type="button"
              onPointerDown={() => { moveInputRef.current.right = true; sendMove(false); }}
              onPointerUp={() => { moveInputRef.current.right = false; sendMove(false); }}
              onPointerLeave={() => { moveInputRef.current.right = false; sendMove(false); }}
              className="flex h-11 w-11 items-center justify-center rounded border-2 border-[#475569] bg-[#0f172a]/85 text-sm font-bold"
            >
              ▶
            </button>
          </div>
        )}
      </div>

      {/* Bottom Inventory / Weapon Bar */}
      <div className="border-t-4 border-[#334155] bg-[#1e293b] px-3 py-2">
        {view?.phase === "BUILD" ? (
          <div className="flex flex-col gap-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1">
                {MAT_TABS.map((tab, idx) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(tab.id);
                      if (tab.id === "deco") {
                        setSelectedDeco("lantern");
                      } else {
                        setSelectedDeco(null);
                        const first = BLOCK_CATALOG.find((b) => b.mat === tab.id);
                        if (first) setSelectedAsset(first.id);
                      }
                    }}
                    className={`rounded border-2 px-2 py-0.5 text-[11px] font-bold ${
                      activeTab === tab.id
                        ? "border-[#fbbf24] bg-[#0f172a] text-[#fde047]"
                        : "border-[#475569] bg-[#0f172a]/60 text-slate-300"
                    }`}
                  >
                    [{idx + 1}] {tab.label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setRotated((r) => !r)}
                  className="rounded border-2 border-[#475569] bg-[#0f172a] px-2.5 py-1 text-xs font-bold"
                >
                  Rotate [R] {rotated ? "90°" : "0°"}
                </button>
                <button
                  type="button"
                  onClick={() => setRemoveMode((r) => !r)}
                  className={`rounded border-2 px-2.5 py-1 text-xs font-bold ${
                    removeMode ? "border-red-400 bg-red-950 text-red-200" : "border-[#475569] bg-[#0f172a]"
                  }`}
                >
                  Remove
                </button>
                <button
                  type="button"
                  disabled={mySeat?.finishedBuild}
                  onClick={() => void sendGameAction("finish_build", {})}
                  className="rounded border-2 border-[#22c55e] bg-[#16a34a] px-3 py-1 text-xs font-extrabold text-white disabled:opacity-50"
                >
                  {mySeat?.finishedBuild ? "Waiting..." : "Finished Building"}
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {activeTab === "deco"
                ? DECO_META.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => {
                        setRemoveMode(false);
                        setSelectedDeco(d.id);
                      }}
                      className={`rounded border-2 px-2.5 py-1 text-xs font-bold ${
                        !removeMode && selectedDeco === d.id
                          ? "border-[#38bdf8] bg-[#0f172a] text-[#7dd3fc]"
                          : "border-[#475569] bg-[#0f172a]/70 text-slate-200"
                      }`}
                    >
                      {d.label} ({mySeat?.decoInventory[d.id] ?? 0})
                    </button>
                  ))
                : visibleBlocks.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => {
                        setSelectedDeco(null);
                        setRemoveMode(false);
                        setSelectedAsset(b.id);
                      }}
                      className={`rounded border-2 px-2.5 py-1 text-xs font-bold ${
                        !removeMode && !selectedDeco && selectedAsset === b.id
                          ? "border-[#fbbf24] bg-[#0f172a] text-[#fde047]"
                          : "border-[#475569] bg-[#0f172a]/70 text-slate-200"
                      }`}
                    >
                      {b.label} ({mySeat?.inventory[b.id] ?? 0})
                    </button>
                  ))}
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {WEAPON_META.map((w, idx) => (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => setSelectedWeapon(w.id)}
                  className={`rounded border-2 px-2.5 py-1 text-xs font-bold ${
                    selectedWeapon === w.id
                      ? "border-[#fbbf24] bg-[#0f172a] text-[#fde047]"
                      : "border-[#475569] bg-[#0f172a]/70 text-slate-200"
                  }`}
                >
                  [{idx + 1}] {w.label}
                </button>
              ))}
            </div>
            <div className="text-xs font-semibold text-slate-300">
              {mySeat && mySeat.cooldownMs > 0
                ? `Reloading ${(mySeat.cooldownMs / 1000).toFixed(1)}s...`
                : myTurnActive
                  ? "Aim & fire! (A/D + W to move)"
                  : "Waiting for opponent..."}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
