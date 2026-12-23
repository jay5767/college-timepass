import { useEffect, useRef, useState } from "react";
import type { GamePlayProps } from "../../registry/GameRegistry";
import { useSocket } from "../../context/SocketContext";
import { SiegeAudio } from "./audio";
import { ParticlePool } from "./particles";
import { createSiegeSpriteAtlas, type BlockMaterial, type DecoType, type SiegeSpriteAtlas } from "./sprites";

type WeaponId = "basic" | "heavy" | "triple" | "blaster" | "bouncer" | "disruptor";

interface SiegeSeatView {
  playerId: string;
  nickname: string;
  isBot: boolean;
  connected: boolean;
  hp: number;
  maxHp: number;
  inventory: Record<BlockMaterial, number>;
  decoInventory: Record<DecoType, number>;
  finishedBuild: boolean;
  cooldownMs: number;
  blockCount: number;
}

interface SiegeBlockView {
  id: number;
  o: 0 | 1;
  m: BlockMaterial;
  x: number;
  y: number;
  a: number;
  w: number;
  h: number;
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
  a: number;
  w: number;
  h: number;
}

interface SiegeProjView {
  id: number;
  o: 0 | 1;
  w: WeaponId;
  x: number;
  y: number;
  vx: number;
  vy: number;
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
  activeTurnIdx: 0 | 1;
  turnTimeLeftMs: number;
  seats: [SiegeSeatView, SiegeSeatView];
  blocks: SiegeBlockView[];
  decos: SiegeDecoView[];
  projectiles: SiegeProjView[];
  events: SiegeEventView[];
}

const WORLD_W = 1600;
const WORLD_H = 760;
const GROUND_Y = 680;
const CHAR_POS: [{ x: number; y: number }, { x: number; y: number }] = [
  { x: 200, y: 652 },
  { x: 1400, y: 652 },
];

const MAT_META: Array<{ id: BlockMaterial; label: string; w: number; h: number; color: string }> = [
  { id: "wood", label: "Wood", w: 80, h: 40, color: "#b57642" },
  { id: "stone", label: "Stone", w: 80, h: 40, color: "#7a8594" },
  { id: "concrete", label: "Concrete", w: 40, h: 80, color: "#9ca1a8" },
  { id: "brick", label: "Brick", w: 80, h: 40, color: "#b34432" },
  { id: "steel", label: "Steel", w: 80, h: 40, color: "#627182" },
  { id: "glass", label: "Glass", w: 40, h: 80, color: "#7dd3fc" },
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

  const [selectedMat, setSelectedMat] = useState<BlockMaterial>("wood");
  const [selectedDeco, setSelectedDeco] = useState<DecoType | null>(null);
  const [rotated, setRotated] = useState(false);
  const [removeMode, setRemoveMode] = useState(false);
  const [selectedWeapon, setSelectedWeapon] = useState<WeaponId>("basic");
  const [muted, setMuted] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const atlasRef = useRef<SiegeSpriteAtlas | null>(null);
  const audioRef = useRef<SiegeAudio>(new SiegeAudio());
  const poolRef = useRef<ParticlePool>(
    new ParticlePool(typeof window !== "undefined" && window.innerWidth < 768 ? 70 : 140)
  );
  const viewRef = useRef<TowerSiegeView | undefined>(view);
  const sendRef = useRef(sendGameAction);
  sendRef.current = sendGameAction;

  const lastEventAtRef = useRef(0);
  const trailsRef = useRef<Map<number, Array<{ x: number; y: number }>>>(new Map());

  const mySeatIdx: 0 | 1 = view && view.seats[1]?.playerId === room.selfId ? 1 : 0;

  const toolRef = useRef({
    mySeatIdx,
    selectedMat,
    selectedDeco,
    rotated,
    removeMode,
    selectedWeapon,
    hoverX: 0,
    hoverY: 0,
    hoverActive: false,
    aiming: false,
    aimX: 0,
    aimY: 0,
  });

  toolRef.current.mySeatIdx = mySeatIdx;
  toolRef.current.selectedMat = selectedMat;
  toolRef.current.selectedDeco = selectedDeco;
  toolRef.current.rotated = rotated;
  toolRef.current.removeMode = removeMode;
  toolRef.current.selectedWeapon = selectedWeapon;

  useEffect(() => {
    audioRef.current.muted = muted;
  }, [muted]);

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

  // Keyboard shortcuts: R rotate, 1-6 select material or weapon
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "r" || e.key === "R") {
        setRotated((r) => !r);
        return;
      }
      const num = Number(e.key);
      if (num >= 1 && num <= 6) {
        const v = viewRef.current;
        if (!v || v.phase === "BUILD") {
          setSelectedDeco(null);
          setRemoveMode(false);
          setSelectedMat(MAT_META[num - 1]!.id);
        } else {
          setSelectedWeapon(WEAPON_META[num - 1]!.id);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    if (!atlasRef.current) atlasRef.current = createSiegeSpriteAtlas();
    const atlas = atlasRef.current;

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
            material: t.selectedMat,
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
      const origin = CHAR_POS[t.mySeatIdx];
      const dx = t.aimX - origin.x;
      const dy = t.aimY - origin.y;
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
    let raf = 0;

    const render = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const v = viewRef.current;
      const t = toolRef.current;

      ctx.clearRect(0, 0, WORLD_W, WORLD_H);
      ctx.drawImage(atlas.backdrop, 0, 0);

      // Build zone grid overlay during Build Phase
      if (v?.phase === "BUILD") {
        const zone = t.mySeatIdx === 0 ? { x: 80, w: 560 } : { x: 960, w: 560 };
        ctx.save();
        ctx.fillStyle = t.mySeatIdx === 0 ? "rgba(220,38,38,0.08)" : "rgba(37,99,235,0.08)";
        ctx.fillRect(zone.x, 160, zone.w, GROUND_Y - 160);
        ctx.strokeStyle = "rgba(255,255,255,0.16)";
        ctx.lineWidth = 1;
        for (let gx = zone.x; gx <= zone.x + zone.w; gx += 40) {
          ctx.beginPath(); ctx.moveTo(gx, 160); ctx.lineTo(gx, GROUND_Y); ctx.stroke();
        }
        for (let gy = 160; gy <= GROUND_Y; gy += 40) {
          ctx.beginPath(); ctx.moveTo(zone.x, gy); ctx.lineTo(zone.x + zone.w, gy); ctx.stroke();
        }
        ctx.strokeStyle = t.mySeatIdx === 0 ? "#ef4444" : "#3b82f6";
        ctx.lineWidth = 3;
        ctx.strokeRect(zone.x, 160, zone.w, GROUND_Y - 160);
        ctx.restore();

        // Ghost block preview
        if (t.hoverActive && !v.seats[t.mySeatIdx]?.finishedBuild && !t.removeMode && !t.selectedDeco) {
          const meta = MAT_META.find((m) => m.id === t.selectedMat)!;
          const bw = t.rotated ? meta.h : meta.w;
          const bh = t.rotated ? meta.w : meta.h;
          const gx = Math.round(t.hoverX / 20) * 20;
          const gy = Math.round(t.hoverY / 20) * 20;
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

      // Draw decorative items
      if (v) {
        for (const d of v.decos) {
          const sp = atlas.decos.get(d.d);
          if (!sp) continue;
          ctx.save();
          ctx.translate(d.x, d.y);
          ctx.rotate(d.a);
          ctx.drawImage(sp, -d.w / 2, -d.h / 2, d.w, d.h);
          ctx.restore();
        }

        // Draw blocks with damage stage & disruptor shake
        for (const b of v.blocks) {
          const ratio = b.maxHp > 0 ? b.hp / b.maxHp : 1;
          const stage = ratio > 0.75 ? 0 : ratio > 0.5 ? 1 : ratio > 0.25 ? 2 : 3;
          const sp = atlas.blocks.get(`${b.m}:${stage}`);
          if (!sp) continue;

          ctx.save();
          const shakeX = b.dis ? (Math.random() - 0.5) * 4 : 0;
          const shakeY = b.dis ? (Math.random() - 0.5) * 4 : 0;
          ctx.translate(b.x + shakeX, b.y + shakeY);
          ctx.rotate(b.a);

          // Rotate sprite cleanly if block orientation was rotated
          if (b.w !== sp.width) {
            ctx.rotate(Math.PI / 2);
            ctx.drawImage(sp, -sp.width / 2, -sp.height / 2);
          } else {
            ctx.drawImage(sp, -b.w / 2, -b.h / 2, b.w, b.h);
          }

          if (b.dis) {
            ctx.strokeStyle = "#c084fc";
            ctx.lineWidth = 3;
            ctx.strokeRect(-b.w / 2, -b.h / 2, b.w, b.h);
          }
          ctx.restore();
        }

        // Draw characters
        for (const i of [0, 1] as const) {
          const cp = CHAR_POS[i];
          const sp = atlas.chars[i];
          ctx.drawImage(sp, cp.x - 28, cp.y - 34, 56, 64);
        }

        // Draw projectiles & trails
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
          if (tr.length > 10) tr.shift();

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

          ctx.save();
          ctx.fillStyle = wColor;
          ctx.strokeStyle = "#0f172a";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.w === "heavy" ? 13 : 8, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
      }

      // Aiming arc preview in Combat Phase
      if (v?.phase === "COMBAT" && t.aiming) {
        const origin = CHAR_POS[t.mySeatIdx];
        const dx = t.aimX - origin.x;
        const dy = t.aimY - origin.y;
        const dist = Math.hypot(dx, dy);
        const power = Math.max(0.25, Math.min(1, dist / 420));
        const ang = Math.atan2(dy, dx);

        ctx.save();
        ctx.strokeStyle = "#fde047";
        ctx.lineWidth = 3;
        ctx.setLineDash([8, 8]);
        ctx.beginPath();
        ctx.moveTo(origin.x, origin.y - 10);
        ctx.lineTo(origin.x + Math.cos(ang) * (power * 320), origin.y - 10 + Math.sin(ang) * (power * 320));
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = "#0f172a";
        ctx.fillRect(origin.x - 30, origin.y - 60, 60, 22);
        ctx.fillStyle = "#fde047";
        ctx.font = "bold 14px monospace";
        ctx.textAlign = "center";
        ctx.fillText(`${Math.round(power * 100)}%`, origin.x, origin.y - 44);
        ctx.restore();
      }

      // Pooled particles & debris
      poolRef.current.updateAndDraw(ctx, dt);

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
  }, []);

  const p0 = view?.seats[0];
  const p1 = view?.seats[1];
  const mySeat = view?.seats[mySeatIdx];
  const secsLeft = Math.ceil((view?.phaseTimeLeftMs ?? 0) / 1000);
  const myTurnActive =
    view?.phase === "COMBAT" &&
    (view.turnMode === "simultaneous" || view.activeTurnIdx === mySeatIdx);

  return (
    <div className="flex h-[100dvh] w-full flex-col bg-[#0f172a] text-white select-none">
      {/* Top Pixel-Art HUD */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b-4 border-[#334155] bg-[#1e293b] px-3 py-2">
        {/* Player 1 (Red) */}
        <div className="flex items-center gap-2 rounded border-2 border-[#ef4444] bg-[#0f172a] px-2.5 py-1">
          <div className="h-7 w-7 rounded border border-[#fca5a5] bg-[#dc2626]" />
          <div className="min-w-[100px]">
            <div className="flex items-center justify-between text-xs font-bold text-[#fca5a5]">
              <span>{p0?.nickname ?? "P1"}</span>
              <span>{p0?.blockCount ?? 0} blk</span>
            </div>
            <div className="mt-0.5 h-2.5 w-full overflow-hidden rounded-sm bg-[#334155]">
              <div
                className="h-full bg-[#ef4444] transition-all"
                style={{ width: `${Math.max(0, p0?.hp ?? 100)}%` }}
              />
            </div>
          </div>
        </div>

        {/* Center Timer & Phase */}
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
          <span className="mt-0.5 font-mono text-base font-bold text-white">{secsLeft}s</span>
        </div>

        {/* Player 2 (Blue) + Controls */}
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-2 rounded border-2 border-[#3b82f6] bg-[#0f172a] px-2.5 py-1">
            <div className="min-w-[100px]">
              <div className="flex items-center justify-between text-xs font-bold text-[#93c5fd]">
                <span>{p1?.nickname ?? "P2"}</span>
                <span>{p1?.blockCount ?? 0} blk</span>
              </div>
              <div className="mt-0.5 h-2.5 w-full overflow-hidden rounded-sm bg-[#334155]">
                <div
                  className="h-full bg-[#3b82f6] transition-all"
                  style={{ width: `${Math.max(0, p1?.hp ?? 100)}%` }}
                />
              </div>
            </div>
            <div className="h-7 w-7 rounded border border-[#93c5fd] bg-[#2563eb]" />
          </div>
          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            className="rounded border-2 border-[#475569] bg-[#0f172a] px-2 py-1 text-xs font-bold"
          >
            {muted ? "Muted" : "SFX"}
          </button>
          <button
            type="button"
            onClick={() => void leaveRoom()}
            className="rounded border-2 border-[#475569] bg-[#0f172a] px-2 py-1 text-xs font-bold text-red-300"
          >
            Leave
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
        />
      </div>

      {/* Bottom Inventory / Weapon Bar */}
      <div className="border-t-4 border-[#334155] bg-[#1e293b] px-3 py-2">
        {view?.phase === "BUILD" ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {MAT_META.map((m, idx) => {
                const count = mySeat?.inventory[m.id] ?? 0;
                const active = !selectedDeco && !removeMode && selectedMat === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setSelectedDeco(null);
                      setRemoveMode(false);
                      setSelectedMat(m.id);
                    }}
                    className={`rounded border-2 px-2.5 py-1 text-xs font-bold ${
                      active ? "border-[#fbbf24] bg-[#0f172a] text-[#fde047]" : "border-[#475569] bg-[#0f172a]/70 text-slate-200"
                    }`}
                  >
                    [{idx + 1}] {m.label} ({count})
                  </button>
                );
              })}
              {DECO_META.map((d) => {
                const count = mySeat?.decoInventory[d.id] ?? 0;
                const active = !removeMode && selectedDeco === d.id;
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => {
                      setRemoveMode(false);
                      setSelectedDeco(d.id);
                    }}
                    className={`rounded border-2 px-2 py-1 text-xs font-bold ${
                      active ? "border-[#38bdf8] bg-[#0f172a] text-[#7dd3fc]" : "border-[#475569] bg-[#0f172a]/70 text-slate-300"
                    }`}
                  >
                    {d.label} ({count})
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2">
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
                Remove (Right-Click)
              </button>
              <button
                type="button"
                disabled={mySeat?.finishedBuild}
                onClick={() => void sendGameAction("finish_build", {})}
                className="rounded border-2 border-[#22c55e] bg-[#16a34a] px-3 py-1 text-xs font-extrabold text-white disabled:opacity-50"
              >
                {mySeat?.finishedBuild ? "Waiting for Opponent..." : "Finished Building"}
              </button>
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
                  ? "Drag or click from your knight to aim & fire!"
                  : "Waiting for opponent's shot..."}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
