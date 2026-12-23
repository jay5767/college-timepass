const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { WebSocketServer } = require("ws");

// ============================================================================
// CONFIG
// ============================================================================
const CONFIG = {
  PORT: Number(process.env.PORT) || 3000,
  SINGLES_WIDTH: 10.97,
  COURT_LENGTH: 23.77,
  HALF_LENGTH: 11.885,
  HALF_WIDTH: 5.485,
  P1_Z: 11.885,
  P2_Z: -11.885,
  NET_CENTER_HEIGHT: 0.914,
  NET_POST_HEIGHT: 1.07,
  BALL_RADIUS: 0.033,
  GRAVITY: -9.8,
  AIR_DRAG: 0.15,
  GROUND_RESTITUTION: 0.75,
  BOUNCE_FRICTION: 0.85,
  NET_RESTITUTION: 0.3,
  REACH_DIST: 1.4,
  REACH_MIN_Y: 0.1,
  REACH_MAX_Y: 1.6,
  HIT_COOLDOWN_MS: 150,
  MAX_BALL_SPEED: 24,
  PLAYER_SPEED: 4,
  BOT_SPEED: 3.2,
  PHYSICS_DT: 1 / 120,
  BROADCAST_HZ: 30,
  AUTO_SERVE_MS: 2000,
  POINT_DELAY_MS: 1200,
  RECONNECT_MS: 30000,
  IDLE_ROOM_MS: 60000,
  REMATCH_TIMEOUT_MS: 20000,
  BOT_REACTION_MIN_MS: 150,
  BOT_REACTION_MAX_MS: 300,
  BOT_DIFFICULTY: {
    easy: { miss: 0.3, aimErr: 1.5 },
    medium: { miss: 0.12, aimErr: 0.8 },
    hard: { miss: 0.04, aimErr: 0.3 },
  },
};

const CODE_CHARS = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
const PUBLIC_DIR = path.join(__dirname, "public");
const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
};

// ============================================================================
// HTTP AND STATIC FILES
// ============================================================================
const server = http.createServer((req, res) => {
  const rawUrl = (req.url || "/").split("?")[0];
  if (rawUrl.includes("..")) {
    res.writeHead(403, { "Content-Type": "text/plain" });
    res.end("Forbidden");
    return;
  }
  const relPath = rawUrl === "/" ? "index.html" : rawUrl.replace(/^\/+/, "");
  const filePath = path.join(PUBLIC_DIR, relPath);
  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403, { "Content-Type": "text/plain" });
    res.end("Forbidden");
    return;
  }
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { "Content-Type": "text/plain" });
      res.end("Not Found");
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { "Content-Type": MIME_TYPES[ext] || "application/octet-stream" });
    res.end(data);
  });
});

const wss = new WebSocketServer({ server });

// ============================================================================
// ROOM MANAGER
// ============================================================================
const rooms = new Map();

function randomCode() {
  let code = "";
  for (let i = 0; i < 4; i++) {
    code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return code;
}

function createUniqueCode() {
  let code = randomCode();
  while (rooms.has(code)) code = randomCode();
  return code;
}

function makePlayer(role, name, ws, token) {
  return {
    role,
    name: String(name || (role === 1 ? "Player 1" : "Player 2")).slice(0, 12),
    ws,
    token,
    connected: Boolean(ws),
    x: 0,
    targetX: 0,
    aimX: 0,
    aimZ: role === 1 ? -8 : 8,
    shotType: "flat",
    lastHitAt: 0,
    swingUntil: 0,
    rematchAccepted: false,
  };
}

function createRoomState(code, mode, difficulty) {
  return {
    code,
    mode, // "bot" | "human"
    difficulty: CONFIG.BOT_DIFFICULTY[difficulty] ? difficulty : "medium",
    players: { 1: null, 2: null },
    matchState: mode === "bot" ? "SERVE" : "WAITING", // WAITING | SERVE | PLAY | POINT_PAUSE | PAUSED | MATCH_OVER
    serving: 1,
    pausedBy: null,
    pausePrevState: "PLAY",
    disconnectTimer: null,
    idleSince: null,
    rematchTimer: null,
    serveTimerAt: Date.now() + CONFIG.AUTO_SERVE_MS,
    pointResumeAt: 0,
    acc: 0,
    lastTickAt: Date.now(),
    ball: {
      x: 0,
      y: 1.0,
      z: CONFIG.P1_Z - 0.5,
      vx: 0,
      vy: 0,
      vz: 0,
      lastHitter: 1,
      bounceOnSide: 0,
      inPlay: false,
      shotType: "flat",
      reachedApex: false,
    },
    score: {
      points: { 1: 0, 2: 0 },
      games: { 1: 0, 2: 0 },
    },
    bot: {
      reactionReadyAt: 0,
      willSwing: false,
      decidedBallId: 0,
      ballSeq: 1,
    },
  };
}

function deleteRoom(code, reason) {
  const room = rooms.get(code);
  if (!room) return;
  if (room.disconnectTimer) clearTimeout(room.disconnectTimer);
  if (room.rematchTimer) clearTimeout(room.rematchTimer);
  rooms.delete(code);
  console.log(`[room deleted] ${code} (${reason})`);
}

// ============================================================================
// SIMULATION
// ============================================================================
function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function netHeightAt(x) {
  const t = clamp(Math.abs(x) / CONFIG.HALF_WIDTH, 0, 1);
  return CONFIG.NET_CENTER_HEIGHT + (CONFIG.NET_POST_HEIGHT - CONFIG.NET_CENTER_HEIGHT) * t;
}

function resetServePosition(room) {
  const srv = room.serving;
  const p = room.players[srv];
  const sx = p ? p.x : 0;
  const sz = srv === 1 ? CONFIG.P1_Z - 0.4 : CONFIG.P2_Z + 0.4;
  room.ball = {
    x: sx,
    y: 1.05,
    z: sz,
    vx: 0,
    vy: 0,
    vz: 0,
    lastHitter: srv,
    bounceOnSide: 0,
    inPlay: false,
    shotType: "flat",
    reachedApex: false,
  };
  room.serveTimerAt = Date.now() + CONFIG.AUTO_SERVE_MS;
}

function performServe(room, now) {
  if (room.matchState !== "SERVE") return;
  const srv = room.serving;
  const hitter = room.players[srv];
  if (!hitter) return;
  room.ball.x = hitter.x;
  room.ball.y = 1.15;
  room.ball.z = srv === 1 ? CONFIG.P1_Z - 0.4 : CONFIG.P2_Z + 0.4;
  const tx = srv === 1 ? hitter.aimX : (Math.random() * 2 - 1) * 3.5;
  const tz = srv === 1 ? clamp(hitter.aimZ, -CONFIG.HALF_LENGTH + 1, -1.5) : 7.5;
  const vel = solveLaunch(
    room.ball.x,
    room.ball.y,
    room.ball.z,
    tx,
    tz,
    hitter.shotType,
    srv === 1 ? -1 : 1
  );
  room.ball.vx = vel.vx;
  room.ball.vy = vel.vy;
  room.ball.vz = vel.vz;
  room.ball.lastHitter = srv;
  room.ball.bounceOnSide = 0;
  room.ball.inPlay = true;
  room.ball.shotType = hitter.shotType;
  room.ball.reachedApex = false;
  hitter.lastHitAt = now;
  hitter.swingUntil = now + 250;
  room.bot.ballSeq += 1;
  room.matchState = "PLAY";
  broadcastEvent(room, "hit", srv);
}

function tryHitBall(room, role, now) {
  if (room.matchState !== "PLAY") return false;
  const p = room.players[role];
  if (!p) return false;
  if (now - p.lastHitAt < CONFIG.HIT_COOLDOWN_MS) return false;

  const b = room.ball;
  const onSide = role === 1 ? b.z > 0 : b.z < 0;
  if (!onSide) return false;

  const pZ = role === 1 ? CONFIG.P1_Z : CONFIG.P2_Z;
  const horizDist = Math.hypot(b.x - p.x, b.z - pZ);
  if (horizDist > CONFIG.REACH_DIST) return false;
  if (b.y < CONFIG.REACH_MIN_Y || b.y > CONFIG.REACH_MAX_Y) return false;

  const sign = role === 1 ? -1 : 1;
  const vel = solveLaunch(b.x, b.y, b.z, p.aimX, p.aimZ, p.shotType, sign);
  b.vx = vel.vx;
  b.vy = vel.vy;
  b.vz = vel.vz;
  b.lastHitter = role;
  b.bounceOnSide = 0;
  b.shotType = p.shotType;
  b.reachedApex = false;
  p.lastHitAt = now;
  p.swingUntil = now + 250;
  room.bot.ballSeq += 1;
  broadcastEvent(room, "hit", role);
  return true;
}

function stepRoomSimulation(room, now) {
  if (room.matchState === "WAITING" || room.matchState === "PAUSED" || room.matchState === "MATCH_OVER") {
    room.lastTickAt = now;
    return;
  }

  const rawDt = Math.min(0.05, Math.max(0, (now - room.lastTickAt) / 1000));
  room.lastTickAt = now;

  if (room.matchState === "POINT_PAUSE") {
    if (now >= room.pointResumeAt) {
      room.matchState = "SERVE";
      resetServePosition(room);
    }
    return;
  }

  if (room.matchState === "SERVE") {
    moveHumanPlayers(room, rawDt);
    const srv = room.players[room.serving];
    if (srv) room.ball.x = srv.x;
    if (now >= room.serveTimerAt) {
      performServe(room, now);
    }
    return;
  }

  room.acc += rawDt;
  while (room.acc >= CONFIG.PHYSICS_DT) {
    room.acc -= CONFIG.PHYSICS_DT;
    const dt = CONFIG.PHYSICS_DT;
    moveHumanPlayers(room, dt);
    if (room.mode === "bot") {
      stepBot(room, dt, now);
    }

    const b = room.ball;
    if (!b.inPlay) continue;

    // 1. Gravity + topspin extra downward accel after apex + air drag
    if (b.vy < 0) b.reachedApex = true;
    const extraG = b.shotType === "topspin" && b.reachedApex ? -2.0 : 0;
    b.vy += (CONFIG.GRAVITY + extraG) * dt;
    const drag = Math.max(0, 1 - CONFIG.AIR_DRAG * dt);
    b.vx *= drag;
    b.vy *= drag;
    b.vz *= drag;

    // 2. Integrate
    const prevZ = b.z;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.z += b.vz * dt;

    // 3. Ground bounce
    if (b.y < CONFIG.BALL_RADIUS) {
      b.y = CONFIG.BALL_RADIUS;
      b.vy = Math.abs(b.vy) * CONFIG.GROUND_RESTITUTION;
      b.vx *= CONFIG.BOUNCE_FRICTION;
      b.vz *= CONFIG.BOUNCE_FRICTION;
      b.bounceOnSide += 1;
      broadcastEvent(room, "bounce", b.z >= 0 ? 1 : 2);

      // 5. Out of bounds on landing
      if (Math.abs(b.x) > CONFIG.HALF_WIDTH || Math.abs(b.z) > CONFIG.HALF_LENGTH) {
        const winner = b.lastHitter === 1 ? 2 : 1;
        awardPoint(room, winner, now, "fault");
        return;
      }
      if (b.bounceOnSide >= 2) {
        const sidePlayer = b.z >= 0 ? 1 : 2;
        const winner = sidePlayer === 1 ? 2 : 1;
        awardPoint(room, winner, now, "point");
        return;
      }
    }

    // 4. Net collision
    if ((prevZ > 0 && b.z <= 0) || (prevZ < 0 && b.z >= 0)) {
      const nh = netHeightAt(b.x);
      if (b.y < nh) {
        b.z = prevZ > 0 ? CONFIG.BALL_RADIUS : -CONFIG.BALL_RADIUS;
        b.vz = -b.vz * CONFIG.NET_RESTITUTION;
        b.vx *= 0.5;
        b.vy *= 0.5;
        broadcastEvent(room, "net", b.lastHitter);
        const spdAfter = Math.hypot(b.vx, b.vy, b.vz);
        if (spdAfter < 1.0) {
          const winner = b.lastHitter === 1 ? 2 : 1;
          awardPoint(room, winner, now, "fault");
          return;
        }
      }
    }

    // 6. Speed cap
    const spd = Math.hypot(b.vx, b.vy, b.vz);
    if (spd > CONFIG.MAX_BALL_SPEED) {
      const sc = CONFIG.MAX_BALL_SPEED / spd;
      b.vx *= sc;
      b.vy *= sc;
      b.vz *= sc;
    }

    // Out of deep bounds safety
    if (Math.abs(b.z) > CONFIG.HALF_LENGTH + 5 || Math.abs(b.x) > CONFIG.HALF_WIDTH + 5) {
      const winner = b.lastHitter === 1 ? 2 : 1;
      awardPoint(room, winner, now, "fault");
      return;
    }
  }
}

function moveHumanPlayers(room, dt) {
  const maxX = CONFIG.HALF_WIDTH - 1;
  for (const role of [1, 2]) {
    if (room.mode === "bot" && role === 2) continue;
    const p = room.players[role];
    if (!p) continue;
    const diff = p.targetX - p.x;
    const step = CONFIG.PLAYER_SPEED * dt;
    if (Math.abs(diff) <= step) p.x = p.targetX;
    else p.x += Math.sign(diff) * step;
    p.x = clamp(p.x, -maxX, maxX);
  }
}

// ============================================================================
// LAUNCH SOLVER
// ============================================================================
function solveLaunch(hx, hy, hz, tx, tz, shotType, sign) {
  const d = Math.abs(tz - hz);
  const ts = [];
  for (let t = 1.1; t <= 2.201; t += 0.05) ts.push(Number(t.toFixed(2)));
  if (shotType === "topspin") ts.reverse();

  for (const T of ts) {
    const vz = (sign * d) / T;
    const vx = (tx - hx) / T;
    const vy = (0 + (9.8 * T * T) / 2 - hy) / T;
    const tNet = Math.abs(hz) / Math.max(0.001, Math.abs(vz));
    const yNet = hy + vy * tNet - 4.9 * tNet * tNet;
    if (yNet < 1.214) continue;
    const spd = Math.hypot(vx, vy, vz);
    if (spd <= CONFIG.MAX_BALL_SPEED) {
      return { vx, vy, vz };
    }
  }

  const fallbackT = 1.8;
  const fallbackZ = sign * 7.5;
  const fd = Math.abs(fallbackZ - hz);
  return {
    vx: (0 - hx) / fallbackT,
    vy: (0 + (9.8 * fallbackT * fallbackT) / 2 - hy) / fallbackT,
    vz: (sign * fd) / fallbackT,
  };
}

// ============================================================================
// BOT CONTROLLER
// ============================================================================
function stepBot(room, dt, now) {
  const botPlayer = room.players[2];
  if (!botPlayer) return;
  const maxX = CONFIG.HALF_WIDTH - 1;
  const diff = room.ball.x - botPlayer.x;
  const step = CONFIG.BOT_SPEED * dt;
  if (Math.abs(diff) <= step) botPlayer.x = room.ball.x;
  else botPlayer.x += Math.sign(diff) * step;
  botPlayer.x = clamp(botPlayer.x, -maxX, maxX);

  const b = room.ball;
  if (b.z < 0 && b.vz < 0) {
    const horizDist = Math.hypot(b.x - botPlayer.x, b.z - CONFIG.P2_Z);
    const inReach =
      horizDist <= CONFIG.REACH_DIST && b.y >= CONFIG.REACH_MIN_Y && b.y <= CONFIG.REACH_MAX_Y;
    if (inReach) {
      if (room.bot.decidedBallId !== room.bot.ballSeq) {
        room.bot.decidedBallId = room.bot.ballSeq;
        const lag =
          CONFIG.BOT_REACTION_MIN_MS +
          Math.random() * (CONFIG.BOT_REACTION_MAX_MS - CONFIG.BOT_REACTION_MIN_MS);
        room.bot.reactionReadyAt = now + lag;
        const tbl = CONFIG.BOT_DIFFICULTY[room.difficulty];
        room.bot.willSwing = Math.random() >= tbl.miss;
      }
      if (room.bot.willSwing && now >= room.bot.reactionReadyAt) {
        const tbl = CONFIG.BOT_DIFFICULTY[room.difficulty];
        const cornerSign = Math.random() < 0.5 ? -1 : 1;
        const baseX = cornerSign * (2.5 + Math.random() * 2.0);
        const errX = (Math.random() * 2 - 1) * tbl.aimErr;
        botPlayer.aimX = clamp(baseX + errX, -CONFIG.HALF_WIDTH, CONFIG.HALF_WIDTH);
        botPlayer.aimZ = clamp(8.5 + (Math.random() * 2 - 1) * tbl.aimErr, 2, CONFIG.HALF_LENGTH - 0.5);
        botPlayer.shotType = Math.random() < 0.5 ? "flat" : "topspin";
        tryHitBall(room, 2, now);
      }
    }
  }
}

// ============================================================================
// SCORING
// ============================================================================
function awardPoint(room, winnerRole, now, eventKind) {
  const loserRole = winnerRole === 1 ? 2 : 1;
  const pts = room.score.points;
  const games = room.score.games;
  let gameWon = false;

  if (pts[winnerRole] >= 3 && pts[loserRole] >= 3) {
    if (pts[winnerRole] === 4) {
      gameWon = true;
    } else if (pts[loserRole] === 4) {
      pts[loserRole] = 3;
    } else {
      pts[winnerRole] = 4;
    }
  } else if (pts[winnerRole] === 3) {
    gameWon = true;
  } else {
    pts[winnerRole] += 1;
  }

  if (gameWon) {
    pts[1] = 0;
    pts[2] = 0;
    games[winnerRole] += 1;
    room.serving = room.serving === 1 ? 2 : 1;
    broadcastEvent(room, "game", winnerRole);

    if (games[winnerRole] >= 6 && games[winnerRole] - games[loserRole] >= 2) {
      finishMatch(room, winnerRole);
      return;
    }
  } else {
    broadcastEvent(room, eventKind || "point", winnerRole);
  }

  room.matchState = "POINT_PAUSE";
  room.pointResumeAt = now + CONFIG.POINT_DELAY_MS;
  room.ball.inPlay = false;
}

function finishMatch(room, winnerRole) {
  room.matchState = "MATCH_OVER";
  room.ball.inPlay = false;
  if (room.players[1]) room.players[1].rematchAccepted = false;
  if (room.players[2]) room.players[2].rematchAccepted = false;
  broadcastJson(room, {
    type: "matchOver",
    winner: winnerRole,
    games: { ...room.score.games },
  });
  if (room.mode === "human") {
    if (room.rematchTimer) clearTimeout(room.rematchTimer);
    room.rematchTimer = setTimeout(() => {
      if (room.matchState === "MATCH_OVER") {
        deleteRoom(room.code, "rematch timeout");
      }
    }, CONFIG.REMATCH_TIMEOUT_MS);
  }
}

// ============================================================================
// MESSAGE HANDLING
// ============================================================================
function sendJson(ws, obj) {
  if (ws && ws.readyState === 1) {
    ws.send(JSON.stringify(obj));
  }
}

wss.on("connection", (ws) => {
  let boundCode = null;
  let boundRole = null;

  ws.on("message", (raw) => {
    if (raw.length > 4096) return;
    let msg;
    try {
      msg = JSON.parse(raw.toString("utf8"));
    } catch {
      return;
    }
    if (!msg || typeof msg.type !== "string") return;

    const now = Date.now();

    if (msg.type === "createBot") {
      const code = createUniqueCode();
      const room = createRoomState(code, "bot", msg.difficulty);
      const token = crypto.randomBytes(12).toString("hex");
      room.players[1] = makePlayer(1, msg.name, ws, token);
      room.players[2] = makePlayer(2, "Bot", null, null);
      rooms.set(code, room);
      boundCode = code;
      boundRole = 1;
      resetServePosition(room);
      console.log(`[bot match started] ${code} (${room.difficulty})`);
      sendJson(ws, { type: "joined", code, token, role: 1, mode: "bot", config: CONFIG });
      return;
    }

    if (msg.type === "createRoom") {
      const code = createUniqueCode();
      const room = createRoomState(code, "human", "medium");
      const token = crypto.randomBytes(12).toString("hex");
      room.players[1] = makePlayer(1, msg.name, ws, token);
      rooms.set(code, room);
      boundCode = code;
      boundRole = 1;
      console.log(`[room created] ${code}`);
      sendJson(ws, { type: "joined", code, token, role: 1, mode: "human", config: CONFIG });
      return;
    }

    if (msg.type === "joinRoom") {
      const code = String(msg.code || "").trim().toUpperCase();
      const room = rooms.get(code);
      if (!room || room.mode !== "human") {
        sendJson(ws, { type: "error", message: "Room not found" });
        return;
      }

      // Token reconnect
      if (msg.token) {
        for (const r of [1, 2]) {
          const p = room.players[r];
          if (p && p.token === msg.token) {
            p.ws = ws;
            p.connected = true;
            boundCode = code;
            boundRole = r;
            room.idleSince = null;
            if (room.disconnectTimer) {
              clearTimeout(room.disconnectTimer);
              room.disconnectTimer = null;
            }
            if (room.matchState === "PAUSED" && room.pausedBy === "disconnect") {
              room.matchState = room.pausePrevState || "PLAY";
              room.pausedBy = null;
              room.lastTickAt = now;
            }
            console.log(`[room joined] ${code} (reconnected P${r})`);
            sendJson(ws, { type: "joined", code, token: p.token, role: r, mode: "human", config: CONFIG });
            const other = room.players[r === 1 ? 2 : 1];
            if (other && other.ws) sendJson(other.ws, { type: "opponentBack" });
            return;
          }
        }
        sendJson(ws, { type: "error", message: "Reconnect session expired" });
        return;
      }

      if (room.players[2] !== null) {
        sendJson(ws, { type: "error", message: "Room is full" });
        return;
      }

      const token = crypto.randomBytes(12).toString("hex");
      room.players[2] = makePlayer(2, msg.name, ws, token);
      room.idleSince = null;
      boundCode = code;
      boundRole = 2;
      room.matchState = "SERVE";
      resetServePosition(room);
      console.log(`[room joined] ${code} (P2 joined)`);
      sendJson(ws, { type: "joined", code, token, role: 2, mode: "human", config: CONFIG });
      return;
    }

    if (!boundCode || !boundRole) return;
    const room = rooms.get(boundCode);
    if (!room) return;
    const player = room.players[boundRole];
    if (!player) return;

    if (msg.type === "input") {
      const maxX = CONFIG.HALF_WIDTH - 1;
      if (typeof msg.x === "number" && Number.isFinite(msg.x)) {
        player.targetX = clamp(msg.x, -maxX, maxX);
      }
      if (typeof msg.aimX === "number" && Number.isFinite(msg.aimX)) {
        player.aimX = clamp(msg.aimX, -CONFIG.HALF_WIDTH, CONFIG.HALF_WIDTH);
      }
      if (typeof msg.aimZ === "number" && Number.isFinite(msg.aimZ)) {
        player.aimZ =
          boundRole === 1
            ? clamp(msg.aimZ, -CONFIG.HALF_LENGTH, -0.5)
            : clamp(msg.aimZ, 0.5, CONFIG.HALF_LENGTH);
      }
      return;
    }

    if (msg.type === "shotType") {
      if (msg.value === "flat" || msg.value === "topspin") {
        player.shotType = msg.value;
      }
      return;
    }

    if (msg.type === "serve") {
      if (room.matchState === "SERVE" && room.serving === boundRole) {
        performServe(room, now);
      }
      return;
    }

    if (msg.type === "hit") {
      if (room.matchState === "SERVE" && room.serving === boundRole) {
        performServe(room, now);
      } else {
        tryHitBall(room, boundRole, now);
      }
      return;
    }

    if (msg.type === "pause") {
      if (room.matchState === "PLAY" || room.matchState === "SERVE") {
        room.pausePrevState = room.matchState;
        room.matchState = "PAUSED";
        room.pausedBy = boundRole;
      }
      return;
    }

    if (msg.type === "resume") {
      if (room.matchState === "PAUSED" && (room.mode === "bot" || room.pausedBy === boundRole)) {
        room.matchState = room.pausePrevState || "PLAY";
        room.pausedBy = null;
        room.lastTickAt = now;
      }
      return;
    }

    if (msg.type === "rematch") {
      if (room.matchState !== "MATCH_OVER") return;
      player.rematchAccepted = true;
      const p1 = room.players[1];
      const p2 = room.players[2];
      if (room.mode === "bot" || (p1 && p1.rematchAccepted && p2 && p2.rematchAccepted)) {
        if (room.rematchTimer) clearTimeout(room.rematchTimer);
        room.score = { points: { 1: 0, 2: 0 }, games: { 1: 0, 2: 0 } };
        room.serving = 1;
        room.matchState = "SERVE";
        resetServePosition(room);
      }
      return;
    }

    if (msg.type === "leave") {
      if (room.mode === "bot") {
        deleteRoom(room.code, "left bot match");
      } else {
        deleteRoom(room.code, "player left");
      }
      boundCode = null;
      boundRole = null;
    }
  });

  ws.on("close", () => {
    if (!boundCode || !boundRole) return;
    const room = rooms.get(boundCode);
    if (!room) return;
    console.log(`[disconnect] ${boundCode} P${boundRole}`);

    if (room.mode === "bot") {
      deleteRoom(boundCode, "human disconnected from bot room");
      return;
    }

    const player = room.players[boundRole];
    if (player) {
      player.connected = false;
      player.ws = null;
    }

    const otherRole = boundRole === 1 ? 2 : 1;
    const other = room.players[otherRole];
    if (!other || !other.connected) {
      room.idleSince = Date.now();
      return;
    }

    sendJson(other.ws, { type: "opponentLeft" });
    if (room.matchState !== "WAITING" && room.matchState !== "MATCH_OVER") {
      if (room.matchState !== "PAUSED") {
        room.pausePrevState = room.matchState;
      }
      room.matchState = "PAUSED";
      room.pausedBy = "disconnect";
      if (room.disconnectTimer) clearTimeout(room.disconnectTimer);
      room.disconnectTimer = setTimeout(() => {
        if (rooms.has(boundCode) && player && !player.connected) {
          finishMatch(room, otherRole);
        }
      }, CONFIG.RECONNECT_MS);
    }
  });
});

// ============================================================================
// BROADCAST
// ============================================================================
function broadcastJson(room, obj) {
  for (const r of [1, 2]) {
    const p = room.players[r];
    if (p && p.connected && p.ws) sendJson(p.ws, obj);
  }
}

function broadcastEvent(room, kind, player) {
  broadcastJson(room, { type: "event", kind, player });
}

setInterval(() => {
  const now = Date.now();
  for (const [code, room] of rooms.entries()) {
    if (room.idleSince && now - room.idleSince >= CONFIG.IDLE_ROOM_MS) {
      deleteRoom(code, "idle 60s");
      continue;
    }
    stepRoomSimulation(room, now);
    const p1 = room.players[1];
    const p2 = room.players[2];
    const snapshot = {
      type: "state",
      t: now,
      ball: { x: room.ball.x, y: room.ball.y, z: room.ball.z },
      players: [
        { x: p1 ? p1.x : 0, aimX: p1 ? p1.aimX : 0, aimZ: p1 ? p1.aimZ : -8, swing: p1 ? now < p1.swingUntil : false },
        { x: p2 ? p2.x : 0, aimX: p2 ? p2.aimX : 0, aimZ: p2 ? p2.aimZ : 8, swing: p2 ? now < p2.swingUntil : false },
      ],
      score: room.score,
      serving: room.serving,
      paused: room.matchState === "PAUSED",
      matchState: room.matchState,
    };
    broadcastJson(room, snapshot);
  }
}, Math.round(1000 / CONFIG.BROADCAST_HZ));

server.listen(CONFIG.PORT, () => {
  console.log(`[server start] Blue Ball Tennis listening on http://localhost:${CONFIG.PORT}`);
});
