export interface AgarRenderCell {
  id: string;
  ownerId: string;
  nickname: string;
  color: string;
  skin: "solid" | "ring" | "target" | "stripes" | "spiral" | "grid";
  x: number;
  y: number;
  radius: number;
  mass: number;
  isSelf: boolean;
}

export interface AgarRenderFood {
  id: string;
  x: number;
  y: number;
  radius: number;
  color: string;
}

export interface AgarRenderEject {
  id: string;
  x: number;
  y: number;
  radius: number;
  color: string;
}

export interface AgarRenderVirus {
  id: string;
  x: number;
  y: number;
  radius: number;
}

export interface AgarRenderState {
  arenaSize: number;
  cameraX: number;
  cameraY: number;
  selfMass: number;
  cells: AgarRenderCell[];
  foods: AgarRenderFood[];
  ejects: AgarRenderEject[];
  viruses: AgarRenderVirus[];
}

export interface InterpolatedVisualState {
  camX: number;
  camY: number;
  zoom: number;
  cells: Map<string, { x: number; y: number; r: number }>;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function computeTargetZoom(selfMass: number, canvasWidth: number): number {
  const massFactor = Math.pow(22 / Math.max(20, selfMass), 0.28);
  const screenFactor = Math.max(0.7, Math.min(1.25, canvasWidth / 960));
  return Math.max(0.36, Math.min(1.2, massFactor * screenFactor));
}

function drawCellSkin(
  ctx: CanvasRenderingContext2D,
  cell: AgarRenderCell,
  x: number,
  y: number,
  r: number
): void {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.clip();

  ctx.fillStyle = cell.color;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);

  if (cell.skin === "ring") {
    ctx.strokeStyle = "rgba(255,255,255,0.45)";
    ctx.lineWidth = Math.max(3, r * 0.18);
    ctx.beginPath();
    ctx.arc(x, y, r * 0.65, 0, Math.PI * 2);
    ctx.stroke();
  } else if (cell.skin === "target") {
    ctx.fillStyle = "rgba(255,255,255,0.32)";
    ctx.beginPath();
    ctx.arc(x, y, r * 0.66, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = cell.color;
    ctx.beginPath();
    ctx.arc(x, y, r * 0.36, 0, Math.PI * 2);
    ctx.fill();
  } else if (cell.skin === "stripes") {
    ctx.fillStyle = "rgba(255,255,255,0.24)";
    const step = Math.max(8, r * 0.36);
    for (let sx = -r * 1.5; sx < r * 1.5; sx += step * 2) {
      ctx.fillRect(x + sx, y - r, step, r * 2);
    }
  } else if (cell.skin === "spiral") {
    ctx.strokeStyle = "rgba(255,255,255,0.38)";
    ctx.lineWidth = Math.max(2, r * 0.1);
    ctx.beginPath();
    for (let a = 0; a < Math.PI * 6; a += 0.35) {
      const rr = (a / (Math.PI * 6)) * r * 0.88;
      const px = x + Math.cos(a) * rr;
      const py = y + Math.sin(a) * rr;
      if (a === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  } else if (cell.skin === "grid") {
    ctx.strokeStyle = "rgba(255,255,255,0.26)";
    ctx.lineWidth = 1.5;
    const step = Math.max(8, r * 0.35);
    for (let offset = -r; offset <= r; offset += step) {
      ctx.beginPath();
      ctx.moveTo(x + offset, y - r);
      ctx.lineTo(x + offset, y + r);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x - r, y + offset);
      ctx.lineTo(x + r, y + offset);
      ctx.stroke();
    }
  }

  // Subtle top highlight
  const grad = ctx.createRadialGradient(x - r * 0.28, y - r * 0.28, r * 0.08, x, y, r);
  grad.addColorStop(0, "rgba(255,255,255,0.28)");
  grad.addColorStop(1, "rgba(0,0,0,0.16)");
  ctx.fillStyle = grad;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);

  ctx.restore();

  // Crisp outer ring
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.lineWidth = cell.isSelf ? Math.max(2.5, r * 0.08) : Math.max(2, r * 0.06);
  ctx.strokeStyle = cell.isSelf ? "rgba(255,255,255,0.9)" : "rgba(0,0,0,0.32)";
  ctx.stroke();
}

function drawVirus(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number
): void {
  const spikes = 18;
  ctx.save();
  ctx.beginPath();
  for (let i = 0; i < spikes * 2; i++) {
    const angle = (i / (spikes * 2)) * Math.PI * 2;
    const rad = i % 2 === 0 ? r * 1.08 : r * 0.88;
    const px = x + Math.cos(angle) * rad;
    const py = y + Math.sin(angle) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = "rgba(34, 197, 94, 0.35)";
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = "#16a34a";
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(x, y, r * 0.52, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(22, 163, 74, 0.28)";
  ctx.fill();
  ctx.restore();
}

export function renderAgarCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  state: AgarRenderState,
  interp: InterpolatedVisualState,
  isDark: boolean
): void {
  // Smooth camera + cell positions for 60fps fluidity
  if (interp.camX === 0 && interp.camY === 0 && state.cameraX !== 0) {
    interp.camX = state.cameraX;
    interp.camY = state.cameraY;
  } else {
    interp.camX = lerp(interp.camX, state.cameraX, 0.25);
    interp.camY = lerp(interp.camY, state.cameraY, 0.25);
  }

  const targetZoom = computeTargetZoom(state.selfMass || 24, width);
  interp.zoom = lerp(interp.zoom, targetZoom, 0.12);

  const liveIds = new Set<string>();
  for (const c of state.cells) {
    liveIds.add(c.id);
    const prev = interp.cells.get(c.id);
    if (!prev) {
      interp.cells.set(c.id, { x: c.x, y: c.y, r: c.radius });
    } else {
      prev.x = lerp(prev.x, c.x, 0.34);
      prev.y = lerp(prev.y, c.y, 0.34);
      prev.r = lerp(prev.r, c.radius, 0.28);
    }
  }
  for (const id of interp.cells.keys()) {
    if (!liveIds.has(id)) interp.cells.delete(id);
  }

  // Background fill
  ctx.fillStyle = isDark ? "#0c0d10" : "#f8fafc";
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  ctx.translate(width / 2, height / 2);
  ctx.scale(interp.zoom, interp.zoom);
  ctx.translate(-interp.camX, -interp.camY);

  // Arena grid lines (clipped view range)
  const viewHalfW = width / (2 * interp.zoom) + 80;
  const viewHalfH = height / (2 * interp.zoom) + 80;
  const minGX = Math.max(0, Math.floor((interp.camX - viewHalfW) / 80) * 80);
  const maxGX = Math.min(state.arenaSize, Math.ceil((interp.camX + viewHalfW) / 80) * 80);
  const minGY = Math.max(0, Math.floor((interp.camY - viewHalfH) / 80) * 80);
  const maxGY = Math.min(state.arenaSize, Math.ceil((interp.camY + viewHalfH) / 80) * 80);

  ctx.strokeStyle = isDark ? "rgba(255,255,255,0.06)" : "rgba(15,23,42,0.06)";
  ctx.lineWidth = 1 / interp.zoom;
  ctx.beginPath();
  for (let gx = minGX; gx <= maxGX; gx += 80) {
    ctx.moveTo(gx, minGY);
    ctx.lineTo(gx, maxGY);
  }
  for (let gy = minGY; gy <= maxGY; gy += 80) {
    ctx.moveTo(minGX, gy);
    ctx.lineTo(maxGX, gy);
  }
  ctx.stroke();

  // Arena border
  ctx.strokeStyle = isDark ? "#f43f5e" : "#e11d48";
  ctx.lineWidth = 6 / interp.zoom;
  ctx.strokeRect(0, 0, state.arenaSize, state.arenaSize);

  // Food pellets
  for (const f of state.foods) {
    ctx.beginPath();
    ctx.arc(f.x, f.y, f.radius, 0, Math.PI * 2);
    ctx.fillStyle = f.color;
    ctx.fill();
  }

  // Ejected mass
  for (const e of state.ejects) {
    ctx.beginPath();
    ctx.arc(e.x, e.y, e.radius, 0, Math.PI * 2);
    ctx.fillStyle = e.color;
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "rgba(255,255,255,0.6)";
    ctx.stroke();
  }

  // Player cells sorted smallest-to-largest so bigger cells render on top
  const sortedCells = [...state.cells].sort((a, b) => a.mass - b.mass);
  for (const c of sortedCells) {
    const pos = interp.cells.get(c.id) ?? { x: c.x, y: c.y, r: c.radius };
    drawCellSkin(ctx, c, pos.x, pos.y, pos.r);

    // Name & mass text
    const fontSize = Math.max(10, Math.min(28, pos.r * 0.42));
    ctx.font = `700 ${fontSize}px Inter, system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineWidth = Math.max(2.5, fontSize * 0.2);
    ctx.strokeStyle = "rgba(0,0,0,0.65)";
    ctx.fillStyle = "#ffffff";

    const yOffset = pos.r >= 24 ? -fontSize * 0.38 : 0;
    ctx.strokeText(c.nickname, pos.x, pos.y + yOffset);
    ctx.fillText(c.nickname, pos.x, pos.y + yOffset);

    if (pos.r >= 24) {
      const massFont = Math.max(9, fontSize * 0.72);
      ctx.font = `700 ${massFont}px "JetBrains Mono", monospace`;
      ctx.strokeText(String(c.mass), pos.x, pos.y + fontSize * 0.6);
      ctx.fillText(String(c.mass), pos.x, pos.y + fontSize * 0.6);
    }
  }

  // Spiky green viruses (drawn above small cells / visually clear)
  for (const v of state.viruses) {
    drawVirus(ctx, v.x, v.y, v.radius);
  }

  ctx.restore();

  // Bottom-left Minimap
  const mapSize = Math.min(112, Math.max(80, width * 0.14));
  const pad = 12;
  const mx = pad;
  const my = height - mapSize - pad;

  ctx.save();
  ctx.fillStyle = isDark ? "rgba(15,15,20,0.72)" : "rgba(255,255,255,0.8)";
  ctx.strokeStyle = isDark ? "rgba(255,255,255,0.18)" : "rgba(15,23,42,0.16)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(mx, my, mapSize, mapSize, 10);
  ctx.fill();
  ctx.stroke();

  const px = mx + (interp.camX / state.arenaSize) * mapSize;
  const py = my + (interp.camY / state.arenaSize) * mapSize;
  ctx.beginPath();
  ctx.arc(px, py, 4, 0, Math.PI * 2);
  ctx.fillStyle = "#06b6d4";
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = "#ffffff";
  ctx.stroke();
  ctx.restore();
}
