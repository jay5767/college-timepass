import type { FootballPlayerView, FootballView, PowerUpKind, TimedSnapshot } from "./types";

const ACCENT = "#2563eb";

interface Palette {
  bg: string;
  pitch: string;
  line: string;
  netFill: string;
  netStroke: string;
  playerFill: string;
  playerStroke: string;
  opponentFill: string;
  opponentStroke: string;
  text: string;
  mutedText: string;
  pickupBg: string;
}

function getPalette(theme: "light" | "dark"): Palette {
  if (theme === "dark") {
    return {
      bg: "#0b0f17",
      pitch: "#111827",
      line: "#334155",
      netFill: "rgba(148, 163, 184, 0.14)",
      netStroke: "#94a3b8",
      playerFill: "#1e293b",
      playerStroke: "#e2e8f0",
      opponentFill: "#1f2937",
      opponentStroke: "#94a3b8",
      text: "#f8fafc",
      mutedText: "#94a3b8",
      pickupBg: "#1e293b",
    };
  }
  return {
    bg: "#f1f5f9",
    pitch: "#ffffff",
    line: "#cbd5e1",
    netFill: "rgba(100, 116, 139, 0.10)",
    netStroke: "#475569",
    playerFill: "#f8fafc",
    playerStroke: "#0f172a",
    opponentFill: "#e2e8f0",
    opponentStroke: "#475569",
    text: "#0f172a",
    mutedText: "#64748b",
    pickupBg: "#f8fafc",
  };
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function drawMonochromePowerIcon(
  ctx: CanvasRenderingContext2D,
  kind: PowerUpKind,
  x: number,
  y: number,
  r: number,
  strokeColor: string
) {
  ctx.save();
  ctx.strokeStyle = strokeColor;
  ctx.fillStyle = strokeColor;
  ctx.lineWidth = 1.8;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  const s = r * 0.55;
  switch (kind) {
    case "powerful_strike": {
      // Lightning bolt
      ctx.beginPath();
      ctx.moveTo(x + s * 0.15, y - s);
      ctx.lineTo(x - s * 0.45, y + s * 0.05);
      ctx.lineTo(x + s * 0.05, y + s * 0.05);
      ctx.lineTo(x - s * 0.15, y + s);
      ctx.lineTo(x + s * 0.5, y - s * 0.05);
      ctx.lineTo(x, y - s * 0.05);
      ctx.closePath();
      ctx.stroke();
      break;
    }
    case "speed_boost": {
      // Double chevron >>
      ctx.beginPath();
      ctx.moveTo(x - s * 0.65, y - s * 0.55);
      ctx.lineTo(x - s * 0.1, y);
      ctx.lineTo(x - s * 0.65, y + s * 0.55);
      ctx.moveTo(x + s * 0.05, y - s * 0.55);
      ctx.lineTo(x + s * 0.6, y);
      ctx.lineTo(x + s * 0.05, y + s * 0.55);
      ctx.stroke();
      break;
    }
    case "magnet_foot": {
      // U-magnet
      ctx.beginPath();
      ctx.arc(x, y - s * 0.1, s * 0.55, 0, Math.PI, false);
      ctx.moveTo(x - s * 0.55, y - s * 0.1);
      ctx.lineTo(x - s * 0.55, y - s * 0.75);
      ctx.moveTo(x + s * 0.55, y - s * 0.1);
      ctx.lineTo(x + s * 0.55, y - s * 0.75);
      ctx.stroke();
      break;
    }
    case "freeze_blast": {
      // Snowflake cross
      for (let i = 0; i < 3; i++) {
        const a = (i * Math.PI) / 3;
        ctx.beginPath();
        ctx.moveTo(x - Math.cos(a) * s * 0.8, y - Math.sin(a) * s * 0.8);
        ctx.lineTo(x + Math.cos(a) * s * 0.8, y + Math.sin(a) * s * 0.8);
        ctx.stroke();
      }
      break;
    }
    case "wall_breaker": {
      // Expanding shockwave ring
      ctx.beginPath();
      ctx.arc(x, y, s * 0.45, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x, y, s * 0.85, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
  }
  ctx.restore();
}

export function interpolateView(
  prevSnap: TimedSnapshot | null,
  currSnap: TimedSnapshot,
  nowMs: number
): FootballView {
  if (!prevSnap || prevSnap.view.phase !== currSnap.view.phase) {
    return currSnap.view;
  }
  const dt = Math.max(16, currSnap.receivedAt - prevSnap.receivedAt);
  const elapsed = Math.max(0, nowMs - currSnap.receivedAt);
  // Smoothly interpolate up to currSnap, then gently extrapolate by velocity (up to 35ms)
  const extraSteps = Math.min(35, elapsed) / (1000 / 60);
  const alpha = Math.min(1, elapsed / dt);

  const clampX = (x: number, r: number) =>
    Math.max(r, Math.min(currSnap.view.fieldWidth - r, x));
  const clampY = (y: number, r: number) =>
    Math.max(r, Math.min(currSnap.view.fieldHeight - r, y));

  const ballBaseX = lerp(prevSnap.view.ball.x, currSnap.view.ball.x, alpha);
  const ballBaseY = lerp(prevSnap.view.ball.y, currSnap.view.ball.y, alpha);
  const br = currSnap.view.ballRadius;
  const pr = currSnap.view.playerRadius;

  const prevPlayers = new Map(prevSnap.view.players.map((p) => [p.id, p]));
  return {
    ...currSnap.view,
    ball: {
      ...currSnap.view.ball,
      x: clampX(ballBaseX + currSnap.view.ball.vx * extraSteps * 0.45, br),
      y: clampY(ballBaseY + currSnap.view.ball.vy * extraSteps * 0.45, br),
      angle: currSnap.view.ball.angle + currSnap.view.ball.spin * extraSteps,
    },
    players: currSnap.view.players.map((p) => {
      const prev = prevPlayers.get(p.id);
      if (!prev) return p;
      const baseX = lerp(prev.x, p.x, alpha);
      const baseY = lerp(prev.y, p.y, alpha);
      return {
        ...p,
        x: clampX(baseX + p.vx * extraSteps * 0.4, pr),
        y: clampY(baseY + p.vy * extraSteps * 0.4, pr),
      };
    }),
  };
}

export function renderFootballCanvas(
  ctx: CanvasRenderingContext2D,
  canvasWidth: number,
  canvasHeight: number,
  view: FootballView,
  selfId: string,
  kickCharge: number,
  theme: "light" | "dark"
) {
  const pal = getPalette(theme);

  ctx.save();
  ctx.fillStyle = pal.bg;
  ctx.fillRect(0, 0, canvasWidth, canvasHeight);

  const pad = 12;
  const availW = Math.max(100, canvasWidth - pad * 2);
  const availH = Math.max(100, canvasHeight - pad * 2);
  const scale = Math.min(availW / view.fieldWidth, availH / view.fieldHeight);

  const drawW = view.fieldWidth * scale;
  const drawH = view.fieldHeight * scale;
  const offsetX = (canvasWidth - drawW) / 2;
  const offsetY = (canvasHeight - drawH) / 2;

  ctx.translate(offsetX, offsetY);
  ctx.scale(scale, scale);

  // Pitch background & border
  ctx.fillStyle = pal.pitch;
  ctx.strokeStyle = pal.line;
  ctx.lineWidth = 3;
  ctx.fillRect(0, 0, view.fieldWidth, view.fieldHeight);
  ctx.strokeRect(0, 0, view.fieldWidth, view.fieldHeight);

  // Pitch markings (center line, center circle, penalty boxes)
  ctx.strokeStyle = pal.line;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(view.fieldWidth / 2, 0);
  ctx.lineTo(view.fieldWidth / 2, view.fieldHeight);
  ctx.stroke();

  if (view.mode === "ffa") {
    ctx.beginPath();
    ctx.moveTo(0, view.fieldHeight / 2);
    ctx.lineTo(view.fieldWidth, view.fieldHeight / 2);
    ctx.stroke();
  }

  ctx.beginPath();
  ctx.arc(view.fieldWidth / 2, view.fieldHeight / 2, Math.min(view.fieldWidth, view.fieldHeight) * 0.14, 0, Math.PI * 2);
  ctx.stroke();

  // Nets
  for (const net of view.nets) {
    const isSelfNet =
      (view.mode === "2v2" &&
        view.players.find((p) => p.id === selfId)?.team === net.ownerId) ||
      (view.mode === "ffa" && net.ownerId === selfId);

    ctx.fillStyle = pal.netFill;
    ctx.strokeStyle = isSelfNet ? ACCENT : pal.netStroke;
    ctx.lineWidth = isSelfNet ? 3 : 2;
    ctx.fillRect(net.x, net.y, net.width, net.height);
    ctx.strokeRect(net.x, net.y, net.width, net.height);

    // Net grid pattern
    ctx.save();
    ctx.beginPath();
    ctx.rect(net.x, net.y, net.width, net.height);
    ctx.clip();
    ctx.strokeStyle = pal.line;
    ctx.lineWidth = 1;
    for (let gx = net.x; gx <= net.x + net.width; gx += 12) {
      ctx.beginPath();
      ctx.moveTo(gx, net.y);
      ctx.lineTo(gx, net.y + net.height);
      ctx.stroke();
    }
    for (let gy = net.y; gy <= net.y + net.height; gy += 12) {
      ctx.beginPath();
      ctx.moveTo(net.x, gy);
      ctx.lineTo(net.x + net.width, gy);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Power-up pickups (simple monochrome circles + icons)
  for (const pickup of view.pickups) {
    ctx.save();
    ctx.fillStyle = pal.pickupBg;
    ctx.strokeStyle = pal.text;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(pickup.x, pickup.y, pickup.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    drawMonochromePowerIcon(ctx, pickup.kind, pickup.x, pickup.y, pickup.radius, pal.text);
    ctx.restore();
  }

  // Players
  const selfPlayer = view.players.find((p) => p.id === selfId);
  for (const p of view.players) {
    if (p.eliminated) continue;
    drawPlayer(ctx, p, p.id === selfId, selfPlayer?.team ?? null, view.playerRadius, kickCharge, pal);
  }

  // Ball motion trail when moving fast
  const ballSpeed = Math.hypot(view.ball.vx, view.ball.vy);
  if (ballSpeed > 3.5) {
    const nx = view.ball.vx / ballSpeed;
    const ny = view.ball.vy / ballSpeed;
    const trailLen = Math.min(36, ballSpeed * 2.4);
    ctx.save();
    ctx.strokeStyle = "rgba(37, 99, 235, 0.28)";
    ctx.lineWidth = view.ballRadius * 1.15;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(view.ball.x, view.ball.y);
    ctx.lineTo(view.ball.x - nx * trailLen, view.ball.y - ny * trailLen);
    ctx.stroke();
    ctx.restore();
  }

  // Ball (single accent color for high contrast + rotating seams)
  ctx.save();
  ctx.translate(view.ball.x, view.ball.y);
  ctx.rotate(view.ball.angle || 0);
  ctx.fillStyle = ACCENT;
  ctx.strokeStyle = theme === "dark" ? "#ffffff" : "#0f172a";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(0, 0, view.ballRadius, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Rotating seam lines so spin & roll are visibly physical
  ctx.strokeStyle = "rgba(255,255,255,0.6)";
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI * 2) / 3;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(a) * view.ballRadius * 0.85, Math.sin(a) * view.ballRadius * 0.85);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(0, 0, view.ballRadius * 0.38, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  ctx.restore();
}

function drawPlayer(
  ctx: CanvasRenderingContext2D,
  p: FootballPlayerView,
  isSelf: boolean,
  selfTeam: "A" | "B" | null,
  radius: number,
  kickCharge: number,
  pal: Palette
) {
  ctx.save();

  // Kick charge ring on self
  if (isSelf && kickCharge > 0) {
    ctx.strokeStyle = ACCENT;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(p.x, p.y, radius + 7, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * kickCharge);
    ctx.stroke();
  }

  // Active power-up or frozen outer ring
  if (p.frozen) {
    ctx.strokeStyle = pal.mutedText;
    ctx.setLineDash([4, 3]);
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(p.x, p.y, radius + 5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  } else if (p.activePowerUp || p.strikeCharged) {
    ctx.strokeStyle = ACCENT;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(p.x, p.y, radius + 5, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Player body
  const isAlly = selfTeam !== null && p.team === selfTeam;
  ctx.fillStyle = isSelf ? ACCENT : isAlly ? pal.playerFill : pal.opponentFill;
  ctx.strokeStyle = isSelf ? "#ffffff" : pal.playerStroke;
  ctx.lineWidth = p.isBot ? 2 : 3;
  if (p.isBot) ctx.setLineDash([5, 3]);

  ctx.beginPath();
  ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.setLineDash([]);

  // Held power-up icon inside player disc
  if (p.heldPowerUp) {
    drawMonochromePowerIcon(
      ctx,
      p.heldPowerUp,
      p.x,
      p.y,
      radius * 0.8,
      isSelf ? "#ffffff" : pal.text
    );
  } else if (p.team) {
    ctx.fillStyle = isSelf ? "#ffffff" : pal.text;
    ctx.font = "700 11px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(p.team, p.x, p.y + 0.5);
  }

  // Name + BOT label above player
  const label = p.isBot ? `${p.nickname} [BOT]` : p.nickname;
  ctx.font = "600 11px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "bottom";
  ctx.fillStyle = pal.text;
  ctx.fillText(label, p.x, p.y - radius - 6);

  ctx.restore();
}
