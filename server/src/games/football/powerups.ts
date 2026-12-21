import Matter from "matter-js";
import type {
  FieldPowerUpPickup,
  FootballParticipant,
  FootballState,
  PowerUpKind,
} from "./types.js";

const ALL_POWERUPS: readonly PowerUpKind[] = [
  "powerful_strike",
  "speed_boost",
  "magnet_foot",
  "freeze_blast",
  "wall_breaker",
];

const PICKUP_RADIUS = 16;
const PICKUP_SPAWN_MIN_MS = 6500;
const PICKUP_SPAWN_MAX_MS = 11000;
const MAX_ACTIVE_PICKUPS = 2;

export function maybeSpawnPickup(state: FootballState, now: number): void {
  if (!state.settings.powerUpsEnabled) return;
  if (state.phase !== "PLAY") return;
  if (state.pickups.length >= MAX_ACTIVE_PICKUPS) return;
  if (now < state.nextPickupAt) return;

  const padX = state.world.fieldWidth * 0.2;
  const padY = state.world.fieldHeight * 0.2;
  const x = padX + Math.random() * (state.world.fieldWidth - padX * 2);
  const y = padY + Math.random() * (state.world.fieldHeight - padY * 2);
  const kind = ALL_POWERUPS[Math.floor(Math.random() * ALL_POWERUPS.length)]!;

  const pickup: FieldPowerUpPickup = {
    id: `pu-${now}-${Math.floor(Math.random() * 9999)}`,
    kind,
    x: Math.round(x),
    y: Math.round(y),
    radius: PICKUP_RADIUS,
    spawnedAt: now,
  };
  state.pickups.push(pickup);
  state.nextPickupAt =
    now + PICKUP_SPAWN_MIN_MS + Math.random() * (PICKUP_SPAWN_MAX_MS - PICKUP_SPAWN_MIN_MS);
}

export function collectPickups(state: FootballState): void {
  if (!state.settings.powerUpsEnabled || state.pickups.length === 0) return;

  for (const p of state.participants) {
    if (p.eliminated || p.heldPowerUp) continue;
    const body = state.world.playerBodies.get(p.id);
    if (!body) continue;

    for (let i = 0; i < state.pickups.length; i++) {
      const pu = state.pickups[i]!;
      const dx = body.position.x - pu.x;
      const dy = body.position.y - pu.y;
      const hitDist = state.world.playerRadius + pu.radius;
      if (dx * dx + dy * dy <= hitDist * hitDist) {
        p.heldPowerUp = pu.kind;
        state.pickups.splice(i, 1);
        break;
      }
    }
  }
}

export function activatePlayerPowerUp(
  state: FootballState,
  actor: FootballParticipant,
  now: number
): boolean {
  if (!state.settings.powerUpsEnabled || !actor.heldPowerUp || actor.eliminated) {
    return false;
  }
  const kind = actor.heldPowerUp;
  actor.heldPowerUp = null;

  switch (kind) {
    case "powerful_strike": {
      actor.strikeCharged = true;
      actor.activePowerUp = kind;
      actor.powerUpUntil = now + 8000;
      return true;
    }
    case "speed_boost": {
      actor.activePowerUp = kind;
      actor.powerUpUntil = now + 4500;
      return true;
    }
    case "magnet_foot": {
      actor.activePowerUp = kind;
      actor.powerUpUntil = now + 3500;
      return true;
    }
    case "freeze_blast": {
      actor.activePowerUp = kind;
      actor.powerUpUntil = now + 1500;
      for (const other of state.participants) {
        if (other.id === actor.id || other.eliminated) continue;
        if (state.settings.mode === "2v2" && other.team === actor.team) continue;
        other.frozenUntil = now + 1600;
        const body = state.world.playerBodies.get(other.id);
        if (body) Matter.Body.setVelocity(body, { x: 0, y: 0 });
      }
      return true;
    }
    case "wall_breaker": {
      actor.activePowerUp = kind;
      actor.powerUpUntil = now + 900;
      const actorBody = state.world.playerBodies.get(actor.id);
      if (!actorBody) return true;
      const range = 175;
      // Push ball
      const bdx = state.world.ball.position.x - actorBody.position.x;
      const bdy = state.world.ball.position.y - actorBody.position.y;
      const bDist = Math.hypot(bdx, bdy);
      if (bDist > 0.1 && bDist <= range) {
        const push = (1 - bDist / range) * 14 + 4;
        Matter.Body.setVelocity(state.world.ball, {
          x: state.world.ball.velocity.x + (bdx / bDist) * push,
          y: state.world.ball.velocity.y + (bdy / bDist) * push,
        });
        state.lastTouchPlayerId = actor.id;
      }
      // Push opponents
      for (const other of state.participants) {
        if (other.id === actor.id || other.eliminated) continue;
        const oBody = state.world.playerBodies.get(other.id);
        if (!oBody) continue;
        const odx = oBody.position.x - actorBody.position.x;
        const ody = oBody.position.y - actorBody.position.y;
        const oDist = Math.hypot(odx, ody);
        if (oDist > 0.1 && oDist <= range) {
          const push = (1 - oDist / range) * 11 + 3;
          Matter.Body.setVelocity(oBody, {
            x: oBody.velocity.x + (odx / oDist) * push,
            y: oBody.velocity.y + (ody / oDist) * push,
          });
        }
      }
      return true;
    }
  }
}

export function applyOngoingPowerUpEffects(state: FootballState, now: number): void {
  for (const p of state.participants) {
    if (p.activePowerUp && now >= p.powerUpUntil) {
      p.activePowerUp = null;
      if (p.strikeCharged) p.strikeCharged = false;
    }
    if (p.activePowerUp === "magnet_foot" && now < p.powerUpUntil && !p.eliminated) {
      const body = state.world.playerBodies.get(p.id);
      if (!body) continue;
      const dx = body.position.x - state.world.ball.position.x;
      const dy = body.position.y - state.world.ball.position.y;
      const dist = Math.hypot(dx, dy);
      const maxPullDist = state.world.playerRadius + state.world.ballRadius + 55;
      if (dist > state.world.playerRadius + state.world.ballRadius + 2 && dist < maxPullDist) {
        const pull = 0.0014;
        Matter.Body.applyForce(state.world.ball, state.world.ball.position, {
          x: (dx / dist) * pull,
          y: (dy / dist) * pull,
        });
      }
    }
  }
}
