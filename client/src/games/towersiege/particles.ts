import type { BlockMaterial } from "./sprites";

interface ParticleSlot {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  rot: number;
  vrot: number;
  life: number;
  maxLife: number;
  color: string;
  gravity: number;
}

const MAT_COLORS: Record<BlockMaterial, string[]> = {
  wood: ["#b57642", "#7a4720", "#9c6234"],
  stone: ["#7a8594", "#5b6470", "#95a1b0"],
  concrete: ["#9ca1a8", "#787c82", "#62666b"],
  brick: ["#b34432", "#9c3727", "#c9bfa9"],
  steel: ["#627182", "#44505e", "#9fb0c4"],
  glass: ["#e0f2fe", "#7dd3fc", "#ffffff"],
};

export class ParticlePool {
  private pool: ParticleSlot[];
  private cursor = 0;
  private maxActive: number;

  constructor(maxParticles: number) {
    this.maxActive = maxParticles;
    this.pool = Array.from({ length: 160 }, () => ({
      active: false,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      size: 6,
      rot: 0,
      vrot: 0,
      life: 0,
      maxLife: 1,
      color: "#fff",
      gravity: 650,
    }));
  }

  setMaxActive(limit: number) {
    this.maxActive = Math.max(20, Math.min(this.pool.length, limit));
  }

  getActiveCount(): number {
    let count = 0;
    for (let i = 0; i < this.maxActive; i++) {
      if (this.pool[i]!.active) count++;
    }
    return count;
  }

  private alloc(): ParticleSlot {
    const slot = this.pool[this.cursor]!;
    this.cursor = (this.cursor + 1) % this.maxActive;
    return slot;
  }

  spawnDebris(x: number, y: number, material: BlockMaterial, count = 10) {
    const palette = MAT_COLORS[material];
    for (let i = 0; i < count; i++) {
      const p = this.alloc();
      const ang = Math.random() * Math.PI * 2;
      const spd = 80 + Math.random() * 240;
      p.active = true;
      p.x = x + (Math.random() - 0.5) * 24;
      p.y = y + (Math.random() - 0.5) * 24;
      p.vx = Math.cos(ang) * spd;
      p.vy = Math.sin(ang) * spd - 90;
      p.size = material === "glass" ? 4 + Math.random() * 5 : 6 + Math.random() * 7;
      p.rot = Math.random() * Math.PI;
      p.vrot = (Math.random() - 0.5) * 10;
      p.life = 0.65 + Math.random() * 0.55;
      p.maxLife = p.life;
      p.color = palette[i % palette.length]!;
      p.gravity = 700;
    }
  }

  spawnExplosion(x: number, y: number, radius = 70) {
    const count = Math.min(18, Math.max(8, Math.round(radius / 6)));
    for (let i = 0; i < count; i++) {
      const p = this.alloc();
      const ang = Math.random() * Math.PI * 2;
      const spd = 50 + Math.random() * 220;
      p.active = true;
      p.x = x;
      p.y = y;
      p.vx = Math.cos(ang) * spd;
      p.vy = Math.sin(ang) * spd - 40;
      p.size = 7 + Math.random() * 9;
      p.rot = 0;
      p.vrot = (Math.random() - 0.5) * 6;
      p.life = 0.35 + Math.random() * 0.35;
      p.maxLife = p.life;
      p.color = i % 3 === 0 ? "#fef08a" : i % 3 === 1 ? "#f97316" : "#ef4444";
      p.gravity = 180;
    }
  }

  updateAndDraw(ctx: CanvasRenderingContext2D, dt: number) {
    for (let i = 0; i < this.maxActive; i++) {
      const p = this.pool[i]!;
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vrot * dt;
      if (p.y > 676) {
        p.y = 676;
        p.vy *= -0.35;
        p.vx *= 0.7;
      }

      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
      ctx.restore();
    }
  }
}
