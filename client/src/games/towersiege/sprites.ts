export type BlockMaterial = "wood" | "brick" | "concrete" | "stone" | "steel" | "glass";

export type BlockAssetId =
  | "wood_crate_braced"
  | "wood_plank_vertical"
  | "wood_beam_long"
  | "wood_frame_post"
  | "wood_truss"
  | "brick_wall_large"
  | "brick_small"
  | "concrete_slab"
  | "concrete_slab_cracked"
  | "concrete_block_window"
  | "concrete_cinder_block"
  | "stone_wall"
  | "stone_ramp_wedge"
  | "stone_arch"
  | "stone_column"
  | "steel_base_plate"
  | "steel_frame_narrow"
  | "steel_frame_braced"
  | "steel_plate_riveted"
  | "steel_corrugated_sheet"
  | "glass_pane_large"
  | "glass_pane_small";

export type DecoType = "lantern" | "flag" | "crate" | "barrel";
export type CharAnim = "idle" | "walk1" | "walk2" | "hit" | "ko";

export interface AtlasRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

export interface SiegeSpriteAtlas {
  backdrop: HTMLCanvasElement;
  atlasCanvas: HTMLCanvasElement;
  rects: Map<string, AtlasRect>;
}

const ASSET_DIMS: Record<BlockAssetId, [number, number]> = {
  wood_crate_braced: [48, 48],
  wood_plank_vertical: [24, 64],
  wood_beam_long: [96, 24],
  wood_frame_post: [32, 80],
  wood_truss: [96, 32],
  brick_wall_large: [64, 48],
  brick_small: [32, 32],
  concrete_slab: [80, 32],
  concrete_slab_cracked: [80, 32],
  concrete_block_window: [48, 48],
  concrete_cinder_block: [48, 32],
  stone_wall: [64, 48],
  stone_ramp_wedge: [48, 48],
  stone_arch: [64, 48],
  stone_column: [32, 80],
  steel_base_plate: [96, 24],
  steel_frame_narrow: [32, 80],
  steel_frame_braced: [48, 64],
  steel_plate_riveted: [64, 48],
  steel_corrugated_sheet: [64, 32],
  glass_pane_large: [32, 64],
  glass_pane_small: [32, 32],
};

function drawDamageOverlay(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, stage: number, color: string) {
  if (stage <= 0) return;
  ctx.fillStyle = color;
  // Pixel-art stepped crack lines
  const p = 2;
  ctx.fillRect(x + Math.floor(w * 0.22), y + 2, p, p * 3);
  ctx.fillRect(x + Math.floor(w * 0.28), y + 8, p, p * 3);
  if (stage >= 2) {
    ctx.fillRect(x + Math.floor(w * 0.34), y + 14, p * 4, p);
    ctx.fillRect(x + Math.floor(w * 0.72), y + h - 10, p, p * 4);
  }
  if (stage >= 3) {
    ctx.fillRect(x + 4, y + Math.floor(h * 0.5), p * 5, p);
    ctx.fillRect(x + Math.floor(w * 0.55), y + Math.floor(h * 0.32), p * 4, p);
    ctx.fillRect(x + Math.floor(w * 0.62), y + Math.floor(h * 0.38), p, p * 5);
  }
}

function paintBlockAsset(ctx: CanvasRenderingContext2D, x: number, y: number, id: BlockAssetId, stage: number) {
  const [w, h] = ASSET_DIMS[id];
  ctx.save();

  if (id.startsWith("wood")) {
    ctx.fillStyle = "#8a5023";
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = "#b57642";
    ctx.fillRect(x + 2, y + 2, w - 4, h - 4);
    ctx.fillStyle = "#6e3d18";
    for (let gy = y + 6; gy < y + h - 4; gy += 8) ctx.fillRect(x + 2, gy, w - 4, 2);

    if (id === "wood_crate_braced" || id === "wood_frame_post" || id === "wood_truss") {
      // Diagonal pixel brace
      ctx.strokeStyle = "#633513";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(x + 4, y + 4);
      ctx.lineTo(x + w - 4, y + h - 4);
      if (id === "wood_truss") {
        ctx.moveTo(x + w - 4, y + 4);
        ctx.lineTo(x + 4, y + h - 4);
      }
      ctx.stroke();
    }
    if (id === "wood_frame_post") {
      ctx.clearRect(x + 8, y + 8, w - 16, h - 16);
      ctx.fillStyle = "#9c6234";
      ctx.fillRect(x, y, 6, h);
      ctx.fillRect(x + w - 6, y, 6, h);
      ctx.fillRect(x, y, w, 6);
      ctx.fillRect(x, y + h - 6, w, 6);
      ctx.strokeStyle = "#6e3d18";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x + 4, y + 6);
      ctx.lineTo(x + w - 4, y + h - 6);
      ctx.stroke();
    }
    ctx.strokeStyle = "#47250b";
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
    drawDamageOverlay(ctx, x, y, w, h, stage, "#2e1605");
  } else if (id.startsWith("brick")) {
    ctx.fillStyle = "#cbd5e1";
    ctx.fillRect(x, y, w, h);
    for (let row = 0; row * 12 < h; row++) {
      const off = (row % 2) * 8;
      for (let col = -1; col * 16 < w; col++) {
        const bx = x + col * 16 + off + 1;
        const by = y + row * 12 + 1;
        const bw = Math.min(14, x + w - bx - 1);
        const bh = Math.min(10, y + h - by - 1);
        if (bw <= 0 || bh <= 0) continue;
        ctx.fillStyle = (row + col) % 2 === 0 ? "#b93829" : "#9c2b1e";
        ctx.fillRect(bx, by, bw, bh);
        ctx.fillStyle = "#df5544";
        ctx.fillRect(bx, by, bw, 2);
      }
    }
    ctx.strokeStyle = "#5c170f";
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
    drawDamageOverlay(ctx, x, y, w, h, stage, "#2e0b07");
  } else if (id.startsWith("concrete")) {
    ctx.fillStyle = "#64748b";
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = "#94a3b8";
    ctx.fillRect(x + 2, y + 2, w - 4, h - 4);
    ctx.fillStyle = "#475569";
    for (let i = 0; i < 14; i++) {
      ctx.fillRect(x + ((i * 19) % (w - 6)) + 3, y + ((i * 13) % (h - 6)) + 3, 2, 2);
    }
    if (id === "concrete_slab_cracked") {
      drawDamageOverlay(ctx, x, y, w, h, Math.max(1, stage), "#1e293b");
    } else if (id === "concrete_block_window") {
      ctx.clearRect(x + 12, y + 12, w - 24, h - 24);
      ctx.strokeStyle = "#334155";
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 12, y + 12, w - 24, h - 24);
    } else if (id === "concrete_cinder_block") {
      ctx.fillStyle = "#334155";
      ctx.fillRect(x + 8, y + 8, 12, h - 16);
      ctx.fillRect(x + w - 20, y + 8, 12, h - 16);
    }
    ctx.strokeStyle = "#334155";
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
    drawDamageOverlay(ctx, x, y, w, h, stage, "#0f172a");
  } else if (id.startsWith("stone")) {
    if (id === "stone_ramp_wedge") {
      ctx.fillStyle = "#64748b";
      ctx.beginPath();
      ctx.moveTo(x, y + h);
      ctx.lineTo(x + w, y + h);
      ctx.lineTo(x, y);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "#1e293b";
      ctx.lineWidth = 2;
      ctx.stroke();
    } else if (id === "stone_arch") {
      ctx.fillStyle = "#788596";
      ctx.fillRect(x, y, w, h);
      ctx.clearRect(x + 14, y + 16, w - 28, h - 16);
      ctx.fillStyle = "#475569";
      ctx.fillRect(x + 2, y + 2, w - 4, 6);
    } else {
      ctx.fillStyle = "#525e6b";
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = "#788596";
      ctx.fillRect(x + 2, y + 2, w - 4, h - 4);
      ctx.fillStyle = "#94a3b8";
      ctx.fillRect(x + 4, y + 4, w - 8, 4);
      if (id === "stone_column") {
        ctx.fillStyle = "#475569";
        ctx.fillRect(x + 8, y + 8, 4, h - 16);
        ctx.fillRect(x + w - 12, y + 8, 4, h - 16);
      }
      ctx.strokeStyle = "#1e293b";
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
    }
    drawDamageOverlay(ctx, x, y, w, h, stage, "#0f172a");
  } else if (id.startsWith("steel")) {
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = "#334155";
    ctx.fillRect(x + 2, y + 2, w - 4, h - 4);

    if (id === "steel_frame_narrow" || id === "steel_frame_braced") {
      ctx.strokeStyle = "#64748b";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(x + 4, y + 4);
      ctx.lineTo(x + w - 4, y + h - 4);
      ctx.moveTo(x + w - 4, y + 4);
      ctx.lineTo(x + 4, y + h - 4);
      ctx.stroke();
    } else if (id === "steel_corrugated_sheet") {
      ctx.fillStyle = "#475569";
      for (let gx = x + 4; gx < x + w - 4; gx += 8) ctx.fillRect(gx, y + 3, 4, h - 6);
    }
    if (id === "steel_base_plate" || id === "steel_plate_riveted") {
      ctx.fillStyle = "#94a3b8";
      for (const [rx, ry] of [[x + 5, y + 5], [x + w - 8, y + 5], [x + 5, y + h - 8], [x + w - 8, y + h - 8]] as const) {
        ctx.fillRect(rx, ry, 3, 3);
      }
    }
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
    drawDamageOverlay(ctx, x, y, w, h, stage, "#020617");
  } else {
    // Glass
    ctx.fillStyle = "rgba(125, 211, 252, 0.42)";
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = "rgba(255, 255, 255, 0.65)";
    ctx.fillRect(x + 4, y + 4, 6, 14);
    ctx.strokeStyle = "#bae6fd";
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
    drawDamageOverlay(ctx, x, y, w, h, stage, "#ffffff");
  }

  ctx.restore();
}

function paintDeco(ctx: CanvasRenderingContext2D, x: number, y: number, deco: DecoType) {
  if (deco === "lantern") {
    ctx.fillStyle = "#1e293b"; ctx.fillRect(x + 8, y + 2, 8, 4); ctx.fillRect(x + 4, y + 6, 16, 20);
    ctx.fillStyle = "#fde047"; ctx.fillRect(x + 7, y + 9, 10, 14);
    ctx.fillStyle = "#f97316"; ctx.fillRect(x + 10, y + 13, 4, 6);
  } else if (deco === "flag") {
    ctx.fillStyle = "#78350f"; ctx.fillRect(x + 4, y + 2, 4, 44);
    ctx.fillStyle = "#f59e0b"; ctx.fillRect(x + 8, y + 4, 18, 14);
    ctx.fillStyle = "#fef08a"; ctx.fillRect(x + 11, y + 8, 10, 5);
  } else if (deco === "crate") {
    ctx.fillStyle = "#854d0e"; ctx.fillRect(x, y, 32, 32);
    ctx.fillStyle = "#a16207"; ctx.fillRect(x + 3, y + 3, 26, 26);
    ctx.fillStyle = "#713f12"; ctx.fillRect(x + 4, y + 14, 24, 4);
  } else {
    ctx.fillStyle = "#7c2d12"; ctx.fillRect(x + 2, y + 2, 26, 34);
    ctx.fillStyle = "#9a3412"; ctx.fillRect(x + 4, y + 4, 22, 30);
    ctx.fillStyle = "#334155"; ctx.fillRect(x + 2, y + 10, 26, 4); ctx.fillRect(x + 2, y + 24, 26, 4);
  }
}

function paintCharFrame(ctx: CanvasRenderingContext2D, x: number, y: number, team: 0 | 1, anim: CharAnim) {
  const primary = anim === "hit" ? "#ffffff" : team === 0 ? "#dc2626" : "#2563eb";
  const dark = anim === "hit" ? "#fecaca" : team === 0 ? "#7f1d1d" : "#1e3a8a";
  const trim = team === 0 ? "#fca5a5" : "#93c5fd";

  ctx.save();
  if (anim === "ko") {
    ctx.translate(x + 28, y + 46);
    ctx.rotate(team === 0 ? -Math.PI / 2 : Math.PI / 2);
    ctx.translate(-28, -32);
  } else {
    ctx.translate(x, y);
  }

  // Boots with walk stride
  ctx.fillStyle = "#1e293b";
  const lOff = anim === "walk1" ? -4 : anim === "walk2" ? 4 : 0;
  const rOff = anim === "walk1" ? 4 : anim === "walk2" ? -4 : 0;
  ctx.fillRect(14 + lOff, 50, 10, 10);
  ctx.fillRect(32 + rOff, 50, 10, 10);

  // Body
  ctx.fillStyle = dark; ctx.fillRect(12, 24, 32, 28);
  ctx.fillStyle = primary; ctx.fillRect(14, 26, 28, 22);
  ctx.fillStyle = trim; ctx.fillRect(24, 28, 8, 16);

  // Helmet
  ctx.fillStyle = anim === "hit" ? "#fff" : "#64748b";
  ctx.fillRect(14, 4, 28, 22);
  ctx.fillStyle = primary; ctx.fillRect(22, 0, 12, 6);
  ctx.fillStyle = "#0f172a"; ctx.fillRect(18, 12, 20, 6);
  ctx.fillStyle = "#fef08a"; ctx.fillRect(team === 0 ? 30 : 20, 13, 5, 4);

  // Launcher arm
  ctx.fillStyle = "#334155";
  if (team === 0) ctx.fillRect(34, 30, 20, 9);
  else ctx.fillRect(2, 30, 20, 9);

  ctx.restore();
}

function buildBackdrop(): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = 1600;
  c.height = 760;
  const ctx = c.getContext("2d")!;
  ctx.imageSmoothingEnabled = false;

  const sky = ctx.createLinearGradient(0, 0, 0, 680);
  sky.addColorStop(0, "#38bdf8");
  sky.addColorStop(0.65, "#7dd3fc");
  sky.addColorStop(1, "#bae6fd");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 1600, 760);

  ctx.fillStyle = "rgba(255,255,255,0.9)";
  for (const [cx, cy, s] of [[160, 110, 1], [470, 80, 1.25], [880, 125, 1.1], [1260, 90, 1.2]] as const) {
    ctx.fillRect(cx, cy, 90 * s, 26 * s);
    ctx.fillRect(cx + 18 * s, cy - 16 * s, 54 * s, 18 * s);
  }

  ctx.fillStyle = "#64748b";
  ctx.beginPath();
  ctx.moveTo(0, 680);
  ctx.lineTo(180, 420); ctx.lineTo(390, 560); ctx.lineTo(640, 390);
  ctx.lineTo(920, 550); ctx.lineTo(1180, 410); ctx.lineTo(1420, 530);
  ctx.lineTo(1600, 440); ctx.lineTo(1600, 680);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "#475569";
  ctx.fillRect(730, 520, 140, 160);
  ctx.fillRect(715, 490, 35, 190);
  ctx.fillRect(850, 490, 35, 190);
  ctx.fillStyle = "#334155";
  ctx.fillRect(780, 590, 40, 90);

  ctx.fillStyle = "#5c3a21";
  ctx.fillRect(0, 680, 1600, 80);
  ctx.fillStyle = "#22c55e";
  ctx.fillRect(0, 672, 1600, 16);
  ctx.fillStyle = "#16a34a";
  for (let x = 0; x < 1600; x += 24) ctx.fillRect(x, 684, 12, 8);

  return c;
}

export function createSiegeSpriteAtlas(): SiegeSpriteAtlas {
  const atlasCanvas = document.createElement("canvas");
  atlasCanvas.width = 1024;
  atlasCanvas.height = 1024;
  const ctx = atlasCanvas.getContext("2d")!;
  ctx.imageSmoothingEnabled = false;

  const rects = new Map<string, AtlasRect>();
  let curX = 0;
  let curY = 0;
  let rowH = 0;

  const alloc = (key: string, w: number, h: number): AtlasRect => {
    if (curX + w + 2 > atlasCanvas.width) {
      curX = 0;
      curY += rowH + 2;
      rowH = 0;
    }
    const r = { sx: curX, sy: curY, sw: w, sh: h };
    rects.set(key, r);
    curX += w + 2;
    rowH = Math.max(rowH, h);
    return r;
  };

  for (const id of Object.keys(ASSET_DIMS) as BlockAssetId[]) {
    const [w, h] = ASSET_DIMS[id];
    for (let stage = 0; stage <= 3; stage++) {
      const r = alloc(`${id}:${stage}`, w, h);
      paintBlockAsset(ctx, r.sx, r.sy, id, stage);
    }
  }

  for (const [deco, dims] of [
    ["lantern", [24, 32]],
    ["flag", [28, 48]],
    ["crate", [32, 32]],
    ["barrel", [30, 38]],
  ] as Array<[DecoType, [number, number]]>) {
    const r = alloc(`deco:${deco}`, dims[0], dims[1]);
    paintDeco(ctx, r.sx, r.sy, deco);
  }

  for (const team of [0, 1] as const) {
    for (const anim of ["idle", "walk1", "walk2", "hit", "ko"] as CharAnim[]) {
      const r = alloc(`char:${team}:${anim}`, 56, 64);
      paintCharFrame(ctx, r.sx, r.sy, team, anim);
    }
  }

  return { backdrop: buildBackdrop(), atlasCanvas, rects };
}
