import Matter from "matter-js";
import type {
  BallPreset,
  FieldSize,
  FootballMode,
  FootballParticipant,
  FootballPhysicsWorld,
  FootballSettings,
  FootballState,
  NetDef,
} from "./types.js";

export const PLAYER_RADIUS = 18;
export const FIXED_STEP_MS = 1000 / 60;
export const SUB_STEPS = 2;

const BALL_PRESETS: Record<
  BallPreset,
  { radius: number; density: number; restitution: number; frictionAir: number }
> = {
  normal: { radius: 13, density: 0.0014, restitution: 0.82, frictionAir: 0.018 },
  light: { radius: 11, density: 0.00085, restitution: 0.88, frictionAir: 0.014 },
  heavy: { radius: 15, density: 0.0024, restitution: 0.72, frictionAir: 0.025 },
};

export function getFieldDimensions(
  mode: FootballMode,
  size: FieldSize
): { width: number; height: number; netSpan: number; netDepth: number } {
  if (mode === "ffa") {
    switch (size) {
      case "small":
        return { width: 660, height: 660, netSpan: 150, netDepth: 34 };
      case "large":
        return { width: 900, height: 900, netSpan: 200, netDepth: 40 };
      case "medium":
      default:
        return { width: 780, height: 780, netSpan: 175, netDepth: 36 };
    }
  }
  switch (size) {
    case "small":
      return { width: 840, height: 500, netSpan: 140, netDepth: 34 };
    case "large":
      return { width: 1200, height: 700, netSpan: 190, netDepth: 40 };
    case "medium":
    default:
      return { width: 1020, height: 600, netSpan: 165, netDepth: 36 };
  }
}

export function buildNets(
  settings: FootballSettings,
  participants: FootballParticipant[],
  width: number,
  height: number,
  netSpan: number,
  netDepth: number
): NetDef[] {
  if (settings.mode === "2v2") {
    return [
      {
        id: "teamA",
        ownerId: "A",
        label: "Team A",
        x: 0,
        y: height / 2 - netSpan / 2,
        width: netDepth,
        height: netSpan,
        side: "left",
      },
      {
        id: "teamB",
        ownerId: "B",
        label: "Team B",
        x: width - netDepth,
        y: height / 2 - netSpan / 2,
        width: netDepth,
        height: netSpan,
        side: "right",
      },
    ];
  }

  const slotOwner = (slot: number) =>
    participants.find((p) => p.slotIndex === slot) ?? participants[slot];

  if (settings.ffaLayout === "corner") {
    const cornerSize = Math.round(netSpan * 0.62);
    const defs: Array<{ slot: number; side: NetDef["side"]; x: number; y: number }> = [
      { slot: 0, side: "tl", x: 0, y: 0 },
      { slot: 1, side: "tr", x: width - cornerSize, y: 0 },
      { slot: 2, side: "bl", x: 0, y: height - cornerSize },
      { slot: 3, side: "br", x: width - cornerSize, y: height - cornerSize },
    ];
    return defs.map((d) => {
      const owner = slotOwner(d.slot);
      return {
        id: `s${d.slot}`,
        ownerId: owner?.id ?? `s${d.slot}`,
        label: owner?.nickname ?? `P${d.slot + 1}`,
        x: d.x,
        y: d.y,
        width: cornerSize,
        height: cornerSize,
        side: d.side,
      };
    });
  }

  // 4-side FFA nets
  const p0 = slotOwner(0);
  const p1 = slotOwner(1);
  const p2 = slotOwner(2);
  const p3 = slotOwner(3);
  return [
    {
      id: "s0",
      ownerId: p0?.id ?? "s0",
      label: p0?.nickname ?? "P1",
      x: 0,
      y: height / 2 - netSpan / 2,
      width: netDepth,
      height: netSpan,
      side: "left",
    },
    {
      id: "s1",
      ownerId: p1?.id ?? "s1",
      label: p1?.nickname ?? "P2",
      x: width - netDepth,
      y: height / 2 - netSpan / 2,
      width: netDepth,
      height: netSpan,
      side: "right",
    },
    {
      id: "s2",
      ownerId: p2?.id ?? "s2",
      label: p2?.nickname ?? "P3",
      x: width / 2 - netSpan / 2,
      y: 0,
      width: netSpan,
      height: netDepth,
      side: "top",
    },
    {
      id: "s3",
      ownerId: p3?.id ?? "s3",
      label: p3?.nickname ?? "P4",
      x: width / 2 - netSpan / 2,
      y: height - netDepth,
      width: netSpan,
      height: netDepth,
      side: "bottom",
    },
  ];
}

export function createPhysicsWorld(
  settings: FootballSettings,
  participants: FootballParticipant[]
): FootballPhysicsWorld {
  const { width, height, netSpan, netDepth } = getFieldDimensions(
    settings.mode,
    settings.fieldSize
  );
  const ballCfg = BALL_PRESETS[settings.ballPreset];
  const nets = buildNets(settings, participants, width, height, netSpan, netDepth);

  const engine = Matter.Engine.create({
    gravity: { x: 0, y: 0, scale: 0 },
    positionIterations: 8,
    velocityIterations: 6,
  });

  const wallThick = 44;
  const staticOpts: Matter.IChamferableBodyDefinition = {
    isStatic: true,
    restitution: 0.78,
    friction: 0.02,
    frictionStatic: 0,
  };

  const walls: Matter.Body[] = [];

  if (settings.mode === "2v2") {
    const gapTop = height / 2 - netSpan / 2;
    const gapBot = height / 2 + netSpan / 2;
    // Top & bottom full walls
    walls.push(
      Matter.Bodies.rectangle(width / 2, -wallThick / 2, width + wallThick * 2, wallThick, staticOpts),
      Matter.Bodies.rectangle(width / 2, height + wallThick / 2, width + wallThick * 2, wallThick, staticOpts)
    );
    // Left wall segments + goal back
    walls.push(
      Matter.Bodies.rectangle(-wallThick / 2, gapTop / 2, wallThick, gapTop, staticOpts),
      Matter.Bodies.rectangle(-wallThick / 2, gapBot + (height - gapBot) / 2, wallThick, height - gapBot, staticOpts),
      Matter.Bodies.rectangle(-wallThick / 2, height / 2, wallThick, netSpan + 16, staticOpts)
    );
    // Right wall segments + goal back
    walls.push(
      Matter.Bodies.rectangle(width + wallThick / 2, gapTop / 2, wallThick, gapTop, staticOpts),
      Matter.Bodies.rectangle(width + wallThick / 2, gapBot + (height - gapBot) / 2, wallThick, height - gapBot, staticOpts),
      Matter.Bodies.rectangle(width + wallThick / 2, height / 2, wallThick, netSpan + 16, staticOpts)
    );
    // Goal posts
    for (const py of [gapTop, gapBot]) {
      walls.push(
        Matter.Bodies.circle(netDepth, py, 6, staticOpts),
        Matter.Bodies.circle(width - netDepth, py, 6, staticOpts)
      );
    }
  } else {
    // FFA solid outer boundary (nets are inside corners/sides)
    walls.push(
      Matter.Bodies.rectangle(width / 2, -wallThick / 2, width + wallThick * 2, wallThick, staticOpts),
      Matter.Bodies.rectangle(width / 2, height + wallThick / 2, width + wallThick * 2, wallThick, staticOpts),
      Matter.Bodies.rectangle(-wallThick / 2, height / 2, wallThick, height + wallThick * 2, staticOpts),
      Matter.Bodies.rectangle(width + wallThick / 2, height / 2, wallThick, height + wallThick * 2, staticOpts)
    );
  }

  const ball = Matter.Bodies.circle(width / 2, height / 2, ballCfg.radius, {
    restitution: ballCfg.restitution,
    friction: 0.01,
    frictionAir: ballCfg.frictionAir,
    frictionStatic: 0,
    density: ballCfg.density,
    label: "ball",
  });

  const playerBodies = new Map<string, Matter.Body>();
  for (const p of participants) {
    const body = Matter.Bodies.circle(p.spawnX, p.spawnY, PLAYER_RADIUS, {
      restitution: 0.45,
      friction: 0.02,
      frictionAir: 0.085,
      frictionStatic: 0,
      density: 0.0028,
      inertia: Infinity,
      label: `player:${p.id}`,
    });
    playerBodies.set(p.id, body);
  }

  Matter.Composite.add(engine.world, [...walls, ball, ...playerBodies.values()]);

  return {
    engine,
    ball,
    playerBodies,
    nets,
    fieldWidth: width,
    fieldHeight: height,
    ballRadius: ballCfg.radius,
    playerRadius: PLAYER_RADIUS,
  };
}

export function resetPositionsToSpawn(state: FootballState): void {
  const { world } = state;
  Matter.Body.setPosition(world.ball, {
    x: world.fieldWidth / 2,
    y: world.fieldHeight / 2,
  });
  Matter.Body.setVelocity(world.ball, { x: 0, y: 0 });

  for (const p of state.participants) {
    const body = world.playerBodies.get(p.id);
    if (!body) continue;
    Matter.Body.setPosition(body, { x: p.spawnX, y: p.spawnY });
    Matter.Body.setVelocity(body, { x: 0, y: 0 });
    p.input = { moveX: 0, moveY: 0 };
    p.frozenUntil = 0;
  }
}

export function stepFootballPhysics(state: FootballState, now: number): void {
  const { world } = state;
  const subDt = FIXED_STEP_MS / SUB_STEPS;

  // Fixed 60Hz sub-stepped Matter.js update so forces, Magnus curve, and collisions stay crisp
  for (let i = 0; i < SUB_STEPS; i++) {
    for (const p of state.participants) {
      if (p.eliminated) continue;
      const body = world.playerBodies.get(p.id);
      if (!body) continue;
      if (now < p.frozenUntil) {
        Matter.Body.setVelocity(body, { x: 0, y: 0 });
        continue;
      }

      const len = Math.hypot(p.input.moveX, p.input.moveY);
      if (len > 0.02) {
        const nx = p.input.moveX / Math.max(1, len);
        const ny = p.input.moveY / Math.max(1, len);
        const speedMult = p.activePowerUp === "speed_boost" && now < p.powerUpUntil ? 1.45 : 1;
        const accelForce = 0.011 * speedMult;
        Matter.Body.applyForce(body, body.position, {
          x: nx * accelForce,
          y: ny * accelForce,
        });
      }

      // Clamp max player velocity
      const maxSpeed = p.activePowerUp === "speed_boost" && now < p.powerUpUntil ? 10.2 : 7.4;
      const speed = Math.hypot(body.velocity.x, body.velocity.y);
      if (speed > maxSpeed) {
        Matter.Body.setVelocity(body, {
          x: (body.velocity.x / speed) * maxSpeed,
          y: (body.velocity.y / speed) * maxSpeed,
        });
      }
    }

    // Magnus curve force from ball spin
    const spin = world.ball.angularVelocity;
    const bvx = world.ball.velocity.x;
    const bvy = world.ball.velocity.y;
    const ballSpeed = Math.hypot(bvx, bvy);
    if (Math.abs(spin) > 0.005 && ballSpeed > 1.2) {
      const curveScale = 0.00018 * spin;
      Matter.Body.applyForce(world.ball, world.ball.position, {
        x: -bvy * curveScale,
        y: bvx * curveScale,
      });
    }
    if (Math.abs(spin) > 0.001) {
      Matter.Body.setAngularVelocity(world.ball, spin * 0.988);
    }

    Matter.Engine.update(world.engine, subDt);
  }

  // Track last player touch for goal credit
  const bx = world.ball.position.x;
  const by = world.ball.position.y;
  const touchDist = world.playerRadius + world.ballRadius + 3;
  for (const p of state.participants) {
    if (p.eliminated) continue;
    const body = world.playerBodies.get(p.id);
    if (!body) continue;
    const dist = Math.hypot(bx - body.position.x, by - body.position.y);
    if (dist <= touchDist) {
      state.lastTouchPlayerId = p.id;
    }
  }

  // Keep ball clamped inside field bounds as an extra anti-tunnel safeguard
  const pad = world.ballRadius;
  if (bx < pad || bx > world.fieldWidth - pad || by < pad || by > world.fieldHeight - pad) {
    Matter.Body.setPosition(world.ball, {
      x: Math.max(pad, Math.min(world.fieldWidth - pad, bx)),
      y: Math.max(pad, Math.min(world.fieldHeight - pad, by)),
    });
  }
}

export function kickBallForPlayer(
  state: FootballState,
  player: FootballParticipant,
  kickPower: number,
  now: number
): boolean {
  if (player.eliminated || now < player.frozenUntil) return false;
  if (now - player.lastKickAt < 180) return false;

  const body = state.world.playerBodies.get(player.id);
  if (!body) return false;

  const dx = state.world.ball.position.x - body.position.x;
  const dy = state.world.ball.position.y - body.position.y;
  const dist = Math.hypot(dx, dy);
  const kickRange = state.world.playerRadius + state.world.ballRadius + 24;

  if (dist > kickRange || dist < 0.001) return false;

  const clampedPower = Math.max(0.25, Math.min(1, kickPower));
  const strikeMult = player.strikeCharged ? 1.85 : 1;
  if (player.strikeCharged) {
    player.strikeCharged = false;
    if (player.activePowerUp === "powerful_strike") {
      player.activePowerUp = null;
    }
  }

  const baseImpulse = (7.8 + clampedPower * 10.5) * strikeMult;
  const rx = dx / dist;
  const ry = dy / dist;
  Matter.Body.setVelocity(state.world.ball, {
    x: state.world.ball.velocity.x * 0.35 + body.velocity.x * 0.45 + rx * baseImpulse,
    y: state.world.ball.velocity.y * 0.35 + body.velocity.y * 0.45 + ry * baseImpulse,
  });

  // Impart spin from tangential player velocity for realistic curve shots
  const cross = body.velocity.x * ry - body.velocity.y * rx;
  Matter.Body.setAngularVelocity(
    state.world.ball,
    Math.max(-0.45, Math.min(0.45, cross * 0.055))
  );

  // Slight physical kick recoil on the player
  Matter.Body.setVelocity(body, {
    x: body.velocity.x - rx * 1.1,
    y: body.velocity.y - ry * 1.1,
  });

  player.lastKickAt = now;
  state.lastTouchPlayerId = player.id;
  return true;
}

export function detectGoalNet(state: FootballState): NetDef | null {
  const bx = state.world.ball.position.x;
  const by = state.world.ball.position.y;

  for (const net of state.world.nets) {
    if (
      bx >= net.x &&
      bx <= net.x + net.width &&
      by >= net.y &&
      by <= net.y + net.height
    ) {
      return net;
    }
  }
  return null;
}
