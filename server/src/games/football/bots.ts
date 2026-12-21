import { activatePlayerPowerUp } from "./powerups.js";
import { kickBallForPlayer } from "./physics.js";
import type { FootballParticipant, FootballSettings, FootballState } from "./types.js";

export function stepBots(state: FootballState, now: number): void {
  if (state.phase !== "PLAY") return;

  const bx = state.world.ball.position.x;
  const by = state.world.ball.position.y;
  const { fieldWidth, fieldHeight } = state.world;
  const diff = state.settings.botDifficulty;

  const reactionScale = diff === "hard" ? 1 : diff === "medium" ? 0.84 : 0.65;
  const kickRange = state.world.playerRadius + state.world.ballRadius + 20;

  for (const bot of state.participants) {
    if ((!bot.isBot && !bot.disconnectedAsBot) || bot.eliminated) continue;
    if (now < bot.frozenUntil) {
      bot.input = { moveX: 0, moveY: 0 };
      continue;
    }

    const body = state.world.playerBodies.get(bot.id);
    if (!body) continue;

    // Use held power-up opportunistically
    if (bot.heldPowerUp) {
      const distToBall = Math.hypot(bx - body.position.x, by - body.position.y);
      if (
        bot.heldPowerUp === "freeze_blast" ||
        bot.heldPowerUp === "speed_boost" ||
        distToBall < kickRange + 35
      ) {
        activatePlayerPowerUp(state, bot, now);
      }
    }

    const distToBall = Math.hypot(bx - body.position.x, by - body.position.y);
    const behavior = bot.disconnectedAsBot ? "movable" : state.settings.botBehavior;

    if (behavior === "static") {
      // Stay anchored near starting position; only kick when ball is close
      const homeDx = bot.spawnX - body.position.x;
      const homeDy = bot.spawnY - body.position.y;
      const homeDist = Math.hypot(homeDx, homeDy);
      if (homeDist > 12) {
        bot.input = {
          moveX: (homeDx / homeDist) * 0.7,
          moveY: (homeDy / homeDist) * 0.7,
        };
      } else {
        bot.input = { moveX: 0, moveY: 0 };
      }

      if (distToBall <= kickRange) {
        kickBallForPlayer(state, bot, 0.75, now);
      }
      continue;
    }

    // Movable bot: chase ball when in defensive/active zone, otherwise return to defensive anchor
    const zoneRadius =
      state.settings.mode === "2v2"
        ? diff === "hard"
          ? fieldWidth * 0.85
          : fieldWidth * 0.62
        : fieldWidth * 0.75;

    const ballDistFromHome = Math.hypot(bx - bot.spawnX, by - bot.spawnY);
    let targetX = bot.spawnX;
    let targetY = bot.spawnY;

    if (ballDistFromHome <= zoneRadius) {
      // Position slightly behind ball relative to opponent goal so bot kicks forward
      let aimX = fieldWidth / 2;
      let aimY = fieldHeight / 2;
      if (state.settings.mode === "2v2") {
        aimX = bot.team === "A" ? fieldWidth : 0;
        aimY = fieldHeight / 2;
      } else {
        // Aim away from own net toward center/other nets
        const ownNet = state.world.nets.find((n) => n.ownerId === bot.id);
        if (ownNet) {
          aimX = fieldWidth - (ownNet.x + ownNet.width / 2);
          aimY = heightClamp(fieldHeight - (ownNet.y + ownNet.height / 2), fieldHeight);
        }
      }
      const toAimX = aimX - bx;
      const toAimY = aimY - by;
      const aimLen = Math.max(1, Math.hypot(toAimX, toAimY));
      targetX = bx - (toAimX / aimLen) * (state.world.ballRadius + 10);
      targetY = by - (toAimY / aimLen) * (state.world.ballRadius + 10);
    }

    const dx = targetX - body.position.x;
    const dy = targetY - body.position.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 6) {
      bot.input = {
        moveX: (dx / dist) * reactionScale,
        moveY: (dy / dist) * reactionScale,
      };
    } else {
      bot.input = { moveX: 0, moveY: 0 };
    }

    if (distToBall <= kickRange) {
      const power = diff === "hard" ? 0.95 : diff === "medium" ? 0.75 : 0.55;
      kickBallForPlayer(state, bot, power, now);
    }
  }
}

function heightClamp(v: number, max: number): number {
  return Math.max(40, Math.min(max - 40, v));
}

export function assignSpawnPositions(
  settings: FootballSettings,
  participants: FootballParticipant[]
): void {
  const { width, height } =
    settings.mode === "ffa"
      ? settings.fieldSize === "small"
        ? { width: 660, height: 660 }
        : settings.fieldSize === "large"
          ? { width: 900, height: 900 }
          : { width: 780, height: 780 }
      : settings.fieldSize === "small"
        ? { width: 840, height: 500 }
        : settings.fieldSize === "large"
          ? { width: 1200, height: 700 }
          : { width: 1020, height: 600 };

  if (settings.mode === "2v2") {
    const teamA = participants.filter((p) => p.team === "A");
    const teamB = participants.filter((p) => p.team === "B");

    teamA.forEach((p, idx) => {
      p.spawnX = width * 0.22;
      p.spawnY =
        teamA.length === 1 ? height * 0.5 : height * (idx === 0 ? 0.34 : 0.66);
    });
    teamB.forEach((p, idx) => {
      p.spawnX = width * 0.78;
      p.spawnY =
        teamB.length === 1 ? height * 0.5 : height * (idx === 0 ? 0.34 : 0.66);
    });
    return;
  }

  const slots: Array<{ x: number; y: number }> =
    settings.ffaLayout === "corner"
      ? [
          { x: width * 0.2, y: height * 0.2 },
          { x: width * 0.8, y: height * 0.2 },
          { x: width * 0.2, y: height * 0.8 },
          { x: width * 0.8, y: height * 0.8 },
        ]
      : [
          { x: width * 0.18, y: height * 0.5 },
          { x: width * 0.82, y: height * 0.5 },
          { x: width * 0.5, y: height * 0.18 },
          { x: width * 0.5, y: height * 0.82 },
        ];

  for (const p of participants) {
    const pos = slots[p.slotIndex % slots.length]!;
    p.spawnX = pos.x;
    p.spawnY = pos.y;
  }
}
