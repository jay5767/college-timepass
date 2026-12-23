export type BlockMaterial = "wood" | "stone" | "concrete" | "brick" | "steel" | "glass";
export type DecoType = "lantern" | "flag" | "crate" | "barrel";

export interface SiegeSpriteAtlas {
  backdrop: HTMLCanvasElement;
  blocks: Map<string, HTMLCanvasElement>;
  decos: Map<DecoType, HTMLCanvasElement>;
  chars: [HTMLCanvasElement, HTMLCanvasElement];
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  ctx.imageSmoothingEnabled = false;
  return [c, ctx];
}

function drawCracks(ctx: CanvasRenderingContext2D, w: number, h: number, stage: number, dark = "#1e1b18") {
  if (stage <= 0) return;
  ctx.strokeStyle = dark;
  ctx.lineWidth = stage >= 3 ? 2.5 : 1.6;
  ctx.beginPath();
  ctx.moveTo(w * 0.2, 2);
  ctx.lineTo(w * 0.35, h * 0.4);
  ctx.lineTo(w * 0.25, h * 0.72);
  if (stage >= 2) {
    ctx.moveTo(w * 0.35, h * 0.4);
    ctx.lineTo(w * 0.65, h * 0.55);
    ctx.moveTo(w * 0.78, h - 2);
    ctx.lineTo(w * 0.62, h * 0.62);
  }
  if (stage >= 3) {
    ctx.moveTo(4, h * 0.5);
    ctx.lineTo(w * 0.5, h * 0.52);
    ctx.lineTo(w - 4, h * 0.32);
  }
  ctx.stroke();
}

function buildBlockSprite(mat: BlockMaterial, w: number, h: number, stage: number): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(w, h);

  if (mat === "wood") {
    ctx.fillStyle = "#9c6234";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#b57642";
    ctx.fillRect(2, 2, w - 4, h - 4);
    ctx.fillStyle = "#7a4720";
    for (let y = 6; y < h - 4; y += 8) {
      ctx.fillRect(3, y, w - 6, 2);
    }
    ctx.fillStyle = "#522e12";
    ctx.fillRect(4, 4, 4, 4);
    ctx.fillRect(w - 8, 4, 4, 4);
    ctx.fillRect(4, h - 8, 4, 4);
    ctx.fillRect(w - 8, h - 8, 4, 4);
    ctx.strokeStyle = "#4d2a10";
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, w - 2, h - 2);
    drawCracks(ctx, w, h, stage, "#3b1d08");
  } else if (mat === "stone") {
    ctx.fillStyle = "#5b6470";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#7a8594";
    ctx.fillRect(2, 2, w - 4, h - 4);
    ctx.fillStyle = "#95a1b0";
    ctx.fillRect(4, 4, w - 8, 6);
    ctx.fillStyle = "#4f5763";
    ctx.fillRect(10, 14, 14, 8);
    ctx.fillRect(w - 26, h - 14, 16, 8);
    ctx.strokeStyle = "#333942";
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, w - 2, h - 2);
    drawCracks(ctx, w, h, stage, "#1f242b");
  } else if (mat === "concrete") {
    ctx.fillStyle = "#787c82";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#9ca1a8";
    ctx.fillRect(2, 2, w - 4, h - 4);
    ctx.fillStyle = "#62666b";
    for (let i = 0; i < 18; i++) {
      ctx.fillRect((i * 17) % (w - 6) + 3, (i * 23) % (h - 6) + 3, 3, 3);
    }
    ctx.strokeStyle = "#42454a";
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, w - 2, h - 2);
    drawCracks(ctx, w, h, stage, "#22252a");
  } else if (mat === "brick") {
    ctx.fillStyle = "#c9bfa9"; // mortar
    ctx.fillRect(0, 0, w, h);
    const bh = 12;
    const bw = 20;
    for (let row = 0; row * bh < h; row++) {
      const offset = (row % 2) * (bw / 2);
      for (let col = -1; col * bw < w; col++) {
        const bx = col * bw + offset + 1;
        const by = row * bh + 1;
        ctx.fillStyle = (row + col) % 2 === 0 ? "#b34432" : "#9c3727";
        ctx.fillRect(bx, by, bw - 2, bh - 2);
        ctx.fillStyle = "#cf5c48";
        ctx.fillRect(bx, by, bw - 2, 2);
      }
    }
    ctx.strokeStyle = "#5c1f16";
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, w - 2, h - 2);
    drawCracks(ctx, w, h, stage, "#30100b");
  } else if (mat === "steel") {
    ctx.fillStyle = "#2b333d";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#44505e";
    ctx.fillRect(3, 3, w - 6, h - 6);
    // Cross braces
    ctx.strokeStyle = "#627182";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(4, 4);
    ctx.lineTo(w - 4, h - 4);
    ctx.moveTo(w - 4, 4);
    ctx.lineTo(4, h - 4);
    ctx.stroke();
    // Rivets
    ctx.fillStyle = "#9fb0c4";
    for (const [rx, ry] of [[6, 6], [w - 9, 6], [6, h - 9], [w - 9, h - 9]] as const) {
      ctx.fillRect(rx, ry, 3, 3);
    }
    ctx.strokeStyle = "#171c22";
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, w - 2, h - 2);
    drawCracks(ctx, w, h, stage, "#10141a");
  } else {
    // Glass
    ctx.fillStyle = "rgba(125, 211, 252, 0.36)";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "rgba(255, 255, 255, 0.55)";
    ctx.beginPath();
    ctx.moveTo(6, 4);
    ctx.lineTo(18, 4);
    ctx.lineTo(6, 26);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#bae6fd";
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, w - 2, h - 2);
    drawCracks(ctx, w, h, stage, "#e0f2fe");
  }

  return c;
}

function buildDecoSprite(deco: DecoType): HTMLCanvasElement {
  if (deco === "lantern") {
    const [c, ctx] = makeCanvas(28, 34);
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(10, 2, 8, 4);
    ctx.fillRect(6, 6, 16, 22);
    ctx.fillStyle = "#fde047";
    ctx.fillRect(9, 9, 10, 16);
    ctx.fillStyle = "#f97316";
    ctx.fillRect(12, 13, 4, 8);
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(8, 28, 12, 4);
    return c;
  }
  if (deco === "flag") {
    const [c, ctx] = makeCanvas(32, 52);
    ctx.fillStyle = "#78350f";
    ctx.fillRect(4, 2, 4, 48);
    ctx.fillStyle = "#f59e0b";
    ctx.fillRect(8, 4, 22, 16);
    ctx.fillStyle = "#fef08a";
    ctx.fillRect(12, 8, 12, 6);
    return c;
  }
  if (deco === "crate") {
    const [c, ctx] = makeCanvas(36, 36);
    ctx.fillStyle = "#854d0e";
    ctx.fillRect(0, 0, 36, 36);
    ctx.fillStyle = "#a16207";
    ctx.fillRect(3, 3, 30, 30);
    ctx.strokeStyle = "#713f12";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(3, 3);
    ctx.lineTo(33, 33);
    ctx.stroke();
    return c;
  }
  const [c, ctx] = makeCanvas(34, 42);
  ctx.fillStyle = "#7c2d12";
  ctx.fillRect(2, 2, 30, 38);
  ctx.fillStyle = "#9a3412";
  ctx.fillRect(5, 4, 24, 34);
  ctx.fillStyle = "#334155";
  ctx.fillRect(2, 10, 30, 4);
  ctx.fillRect(2, 28, 30, 4);
  return c;
}

function buildCharSprite(team: 0 | 1): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(56, 64);
  const primary = team === 0 ? "#dc2626" : "#2563eb";
  const dark = team === 0 ? "#7f1d1d" : "#1e3a8a";
  const trim = team === 0 ? "#fca5a5" : "#93c5fd";

  // Boots
  ctx.fillStyle = "#1e293b";
  ctx.fillRect(14, 52, 10, 10);
  ctx.fillRect(32, 52, 10, 10);

  // Armored body
  ctx.fillStyle = dark;
  ctx.fillRect(12, 26, 32, 28);
  ctx.fillStyle = primary;
  ctx.fillRect(14, 28, 28, 22);
  ctx.fillStyle = trim;
  ctx.fillRect(24, 30, 8, 16);

  // Helmet & visor
  ctx.fillStyle = "#64748b";
  ctx.fillRect(14, 6, 28, 22);
  ctx.fillStyle = primary;
  ctx.fillRect(22, 2, 12, 6);
  ctx.fillStyle = "#0f172a";
  ctx.fillRect(18, 14, 20, 6);
  ctx.fillStyle = "#fef08a";
  ctx.fillRect(team === 0 ? 30 : 20, 15, 5, 4);

  // Cannon/Launcher arm
  ctx.fillStyle = "#334155";
  if (team === 0) {
    ctx.fillRect(34, 32, 20, 9);
  } else {
    ctx.fillRect(2, 32, 20, 9);
  }
  return c;
}

function buildBackdrop(): HTMLCanvasElement {
  const [c, ctx] = makeCanvas(1600, 760);

  // Bright blue pixel-art sky
  const sky = ctx.createLinearGradient(0, 0, 0, 680);
  sky.addColorStop(0, "#38bdf8");
  sky.addColorStop(0.65, "#7dd3fc");
  sky.addColorStop(1, "#bae6fd");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 1600, 760);

  // Pixel clouds
  ctx.fillStyle = "rgba(255, 255, 255, 0.88)";
  for (const [cx, cy, s] of [
    [160, 110, 1],
    [470, 80, 1.25],
    [880, 125, 1.1],
    [1260, 90, 1.2],
  ] as const) {
    ctx.fillRect(cx, cy, 90 * s, 26 * s);
    ctx.fillRect(cx + 18 * s, cy - 16 * s, 54 * s, 18 * s);
  }

  // Distant mountains
  ctx.fillStyle = "#64748b";
  ctx.beginPath();
  ctx.moveTo(0, 680);
  ctx.lineTo(180, 420);
  ctx.lineTo(390, 560);
  ctx.lineTo(640, 390);
  ctx.lineTo(920, 550);
  ctx.lineTo(1180, 410);
  ctx.lineTo(1420, 530);
  ctx.lineTo(1600, 440);
  ctx.lineTo(1600, 680);
  ctx.closePath();
  ctx.fill();

  // Castle ruins silhouette in center distance
  ctx.fillStyle = "#475569";
  ctx.fillRect(730, 520, 140, 160);
  ctx.fillRect(715, 490, 35, 190);
  ctx.fillRect(850, 490, 35, 190);
  ctx.fillStyle = "#334155";
  ctx.fillRect(780, 590, 40, 90);

  // Green grassy ground platform
  ctx.fillStyle = "#5c3a21";
  ctx.fillRect(0, 680, 1600, 80);
  ctx.fillStyle = "#22c55e";
  ctx.fillRect(0, 672, 1600, 16);
  ctx.fillStyle = "#16a34a";
  for (let x = 0; x < 1600; x += 24) {
    ctx.fillRect(x, 684, 12, 8);
  }

  return c;
}

export function createSiegeSpriteAtlas(): SiegeSpriteAtlas {
  const blocks = new Map<string, HTMLCanvasElement>();
  const dims: Record<BlockMaterial, [number, number]> = {
    wood: [80, 40],
    stone: [80, 40],
    concrete: [40, 80],
    brick: [80, 40],
    steel: [80, 40],
    glass: [40, 80],
  };
  for (const mat of Object.keys(dims) as BlockMaterial[]) {
    const [w, h] = dims[mat];
    for (let stage = 0; stage <= 3; stage++) {
      blocks.set(`${mat}:${stage}`, buildBlockSprite(mat, w, h, stage));
    }
  }
  const decos = new Map<DecoType, HTMLCanvasElement>();
  for (const d of ["lantern", "flag", "crate", "barrel"] as DecoType[]) {
    decos.set(d, buildDecoSprite(d));
  }
  return {
    backdrop: buildBackdrop(),
    blocks,
    decos,
    chars: [buildCharSprite(0), buildCharSprite(1)],
  };
}
