import Matter from "matter-js";
import {
  BLOCK_ASSETS,
  DECO_ITEMS,
  WEAPONS,
  WORLD,
  type BlockAssetId,
  type BlockMaterial,
  type DecoType,
  type WeaponId,
} from "./config.js";

const { Bodies, Body, Engine, Events, Sleeping, World } = Matter;

export interface BlockEntity {
  id: number;
  ownerIdx: 0 | 1;
  assetId: BlockAssetId;
  material: BlockMaterial;
  w: number;
  h: number;
  rotated: boolean;
  hp: number;
  maxHp: number;
  weight: number;
  disruptedUntil: number;
  body: Matter.Body;
}

export interface DecoEntity {
  id: number;
  ownerIdx: 0 | 1;
  deco: DecoType;
  w: number;
  h: number;
  x: number;
  y: number;
}

export interface ProjectileEntity {
  id: number;
  ownerIdx: 0 | 1;
  weapon: WeaponId;
  bouncesLeft: number;
  pierceLeft: number;
  spawnedAt: number;
  body: Matter.Body;
}

export interface SiegeEvent {
  kind: "hit" | "explode" | "break" | "shatter" | "bounce" | "fire" | "charHit";
  x: number;
  y: number;
  material?: BlockMaterial;
  weapon?: WeaponId;
  radius?: number;
  at: number;
}

export interface CharSimState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  grounded: boolean;
  hitAt: number;
}

export interface SiegePhysicsWorld {
  engine: Matter.Engine;
  blocks: Map<number, BlockEntity>;
  decos: Map<number, DecoEntity>;
  projectiles: Map<number, ProjectileEntity>;
  charBodies: [Matter.Body, Matter.Body];
  charHp: [number, number];
  chars: [CharSimState, CharSimState];
  nextId: number;
  pendingEvents: SiegeEvent[];
}

export function createSiegeWorld(): SiegePhysicsWorld {
  const engine = Engine.create({
    enableSleeping: true,
    gravity: { x: 0, y: 1.05, scale: 0.001 },
  });

  const ground = Bodies.rectangle(WORLD.width / 2, WORLD.groundY + 40, WORLD.width + 200, 80, {
    isStatic: true,
    friction: 0.9,
    restitution: 0.15,
    label: "ground",
  });
  const leftWall = Bodies.rectangle(-30, WORLD.height / 2, 60, WORLD.height + 200, {
    isStatic: true,
    restitution: 0.5,
    label: "wall",
  });
  const rightWall = Bodies.rectangle(WORLD.width + 30, WORLD.height / 2, 60, WORLD.height + 200, {
    isStatic: true,
    restitution: 0.5,
    label: "wall",
  });

  const p1Char = Bodies.rectangle(WORLD.p1CharX, WORLD.charY, WORLD.charW, WORLD.charH, {
    isStatic: true,
    label: "char:0",
    collisionFilter: { category: 0x0002, mask: 0x0001 | 0x0004 },
  });
  const p2Char = Bodies.rectangle(WORLD.p2CharX, WORLD.charY, WORLD.charW, WORLD.charH, {
    isStatic: true,
    label: "char:1",
    collisionFilter: { category: 0x0002, mask: 0x0001 | 0x0004 },
  });

  World.add(engine.world, [ground, leftWall, rightWall, p1Char, p2Char]);

  const sim: SiegePhysicsWorld = {
    engine,
    blocks: new Map(),
    decos: new Map(),
    projectiles: new Map(),
    charBodies: [p1Char, p2Char],
    charHp: [WORLD.charMaxHp, WORLD.charMaxHp],
    chars: [
      { x: WORLD.p1CharX, y: WORLD.charY, vx: 0, vy: 0, facing: 1, grounded: true, hitAt: 0 },
      { x: WORLD.p2CharX, y: WORLD.charY, vx: 0, vy: 0, facing: -1, grounded: true, hitAt: 0 },
    ],
    nextId: 1,
    pendingEvents: [],
  };

  Events.on(engine, "collisionStart", (evt) => {
    const now = Date.now();
    for (const pair of evt.pairs) {
      handleCollisionPair(sim, pair.bodyA, pair.bodyB, now);
    }
  });

  return sim;
}

function getZone(ownerIdx: 0 | 1) {
  return ownerIdx === 0 ? WORLD.p1Zone : WORLD.p2Zone;
}

export function stepCharacterMovement(sim: SiegePhysicsWorld, inputs: [{ moveX: number; jump: boolean }, { moveX: number; jump: boolean }], dtMs: number) {
  const dt = dtMs / 1000;
  for (const idx of [0, 1] as const) {
    if (sim.charHp[idx]! <= 0) continue;
    const ch = sim.chars[idx]!;
    const inp = inputs[idx]!;
    const zone = getZone(idx);

    const speed = 260;
    ch.vx = inp.moveX * speed;
    if (inp.moveX > 0.1) ch.facing = 1;
    else if (inp.moveX < -0.1) ch.facing = -1;

    if (inp.jump && ch.grounded) {
      ch.vy = -440;
      ch.grounded = false;
    }

    ch.vy += 1080 * dt;
    ch.x += ch.vx * dt;
    ch.y += ch.vy * dt;

    const minX = zone.minX + WORLD.charRadius;
    const maxX = zone.maxX - WORLD.charRadius;
    if (ch.x < minX) ch.x = minX;
    if (ch.x > maxX) ch.x = maxX;

    if (ch.y >= WORLD.charY) {
      ch.y = WORLD.charY;
      ch.vy = 0;
      ch.grounded = true;
    }

    Body.setPosition(sim.charBodies[idx]!, { x: ch.x, y: ch.y });
  }
}

export function canPlaceBlock(
  sim: SiegePhysicsWorld,
  ownerIdx: 0 | 1,
  assetId: BlockAssetId,
  x: number,
  y: number,
  rotated: boolean
): { ok: boolean; w: number; h: number; gx: number; gy: number; error?: string } {
  const cfg = BLOCK_ASSETS[assetId];
  const w = rotated ? cfg.h : cfg.w;
  const h = rotated ? cfg.w : cfg.h;
  const snap = WORLD.gridSize / 2;
  const gx = Math.round(x / snap) * snap;
  const gy = Math.round(y / snap) * snap;

  const zone = getZone(ownerIdx);
  if (gx - w / 2 < zone.minX || gx + w / 2 > zone.maxX || gy - h / 2 < zone.minY || gy + h / 2 > zone.maxY) {
    return { ok: false, w, h, gx, gy, error: "Outside build zone" };
  }

  const ch = sim.chars[ownerIdx]!;
  if (
    Math.abs(gx - ch.x) < w / 2 + WORLD.charRadius + 4 &&
    Math.abs(gy - ch.y) < h / 2 + WORLD.charRadius + 4
  ) {
    return { ok: false, w, h, gx, gy, error: "Too close to character" };
  }

  for (const b of sim.blocks.values()) {
    const dx = Math.abs(gx - b.body.position.x);
    const dy = Math.abs(gy - b.body.position.y);
    if (dx < (w + b.w) / 2 - 2 && dy < (h + b.h) / 2 - 2) {
      return { ok: false, w, h, gx, gy, error: "Overlaps existing block" };
    }
  }

  return { ok: true, w, h, gx, gy };
}

export function addBlock(
  sim: SiegePhysicsWorld,
  ownerIdx: 0 | 1,
  assetId: BlockAssetId,
  x: number,
  y: number,
  rotated: boolean
): BlockEntity | null {
  const check = canPlaceBlock(sim, ownerIdx, assetId, x, y, rotated);
  if (!check.ok) return null;

  const cfg = BLOCK_ASSETS[assetId];
  const id = sim.nextId++;
  const density = 0.0008 * cfg.weight;

  let body: Matter.Body;
  if (cfg.shape === "wedge") {
    const hw = check.w / 2;
    const hh = check.h / 2;
    const verts =
      ownerIdx === 0
        ? [
            { x: -hw, y: hh },
            { x: hw, y: hh },
            { x: -hw, y: -hh },
          ]
        : [
            { x: -hw, y: hh },
            { x: hw, y: hh },
            { x: hw, y: -hh },
          ];
    body = Bodies.fromVertices(check.gx, check.gy, [verts], {
      isStatic: true,
      density,
      friction: cfg.friction,
      restitution: cfg.restitution,
      frictionAir: 0.01,
      sleepThreshold: 45,
      label: `block:${id}`,
      collisionFilter: { category: 0x0001, mask: 0x0001 | 0x0002 | 0x0004 },
    });
  } else {
    body = Bodies.rectangle(check.gx, check.gy, check.w, check.h, {
      isStatic: true,
      density,
      friction: cfg.friction,
      restitution: cfg.restitution,
      frictionAir: 0.01,
      sleepThreshold: 45,
      label: `block:${id}`,
      collisionFilter: { category: 0x0001, mask: 0x0001 | 0x0002 | 0x0004 },
    });
  }

  World.add(sim.engine.world, body);
  const entity: BlockEntity = {
    id,
    ownerIdx,
    assetId,
    material: cfg.material,
    w: check.w,
    h: check.h,
    rotated,
    hp: cfg.hp,
    maxHp: cfg.hp,
    weight: cfg.weight,
    disruptedUntil: 0,
    body,
  };
  sim.blocks.set(id, entity);
  return entity;
}

export function addDeco(
  sim: SiegePhysicsWorld,
  ownerIdx: 0 | 1,
  deco: DecoType,
  x: number,
  y: number
): DecoEntity | null {
  const cfg = DECO_ITEMS[deco];
  const zone = getZone(ownerIdx);
  const gx = Math.max(zone.minX + cfg.width / 2, Math.min(zone.maxX - cfg.width / 2, Math.round(x / 16) * 16));
  const gy = Math.max(zone.minY + cfg.height / 2, Math.min(zone.maxY - cfg.height / 2, Math.round(y / 16) * 16));

  // Decorative items are pure static sprites (no physics body overhead!)
  const id = sim.nextId++;
  const entity: DecoEntity = { id, ownerIdx, deco, w: cfg.width, h: cfg.height, x: gx, y: gy };
  sim.decos.set(id, entity);
  return entity;
}

export function removeAtPoint(sim: SiegePhysicsWorld, ownerIdx: 0 | 1, x: number, y: number): BlockAssetId | DecoType | null {
  for (const [id, b] of sim.blocks.entries()) {
    if (b.ownerIdx !== ownerIdx) continue;
    if (Math.abs(x - b.body.position.x) <= b.w / 2 + 4 && Math.abs(y - b.body.position.y) <= b.h / 2 + 4) {
      World.remove(sim.engine.world, b.body);
      sim.blocks.delete(id);
      return b.assetId;
    }
  }
  for (const [id, d] of sim.decos.entries()) {
    if (d.ownerIdx !== ownerIdx) continue;
    if (Math.abs(x - d.x) <= d.w / 2 + 6 && Math.abs(y - d.y) <= d.h / 2 + 6) {
      sim.decos.delete(id);
      return d.deco;
    }
  }
  return null;
}

export function unlockPhysicsForCombat(sim: SiegePhysicsWorld) {
  for (const b of sim.blocks.values()) {
    Body.setStatic(b.body, false);
    Sleeping.set(b.body, false);
  }
}

export function spawnWeaponShot(
  sim: SiegePhysicsWorld,
  ownerIdx: 0 | 1,
  weaponId: WeaponId,
  angleRad: number,
  power01: number,
  now: number
) {
  const cfg = WEAPONS[weaponId];
  const ch = sim.chars[ownerIdx]!;
  const originX = ch.x + (ownerIdx === 0 ? 24 : -24);
  const originY = ch.y - 10;
  const clampedPower = Math.max(0.25, Math.min(1, power01));
  const speed = cfg.speed * (0.45 + 0.55 * clampedPower);

  for (let i = 0; i < cfg.projectiles; i++) {
    const offset = cfg.projectiles === 1 ? 0 : (i - (cfg.projectiles - 1) / 2) * cfg.spreadRad;
    const a = angleRad + offset;
    const id = sim.nextId++;
    const body = Bodies.circle(originX, originY, cfg.radius, {
      mass: cfg.mass,
      restitution: cfg.bounces > 0 ? 0.88 : 0.25,
      friction: 0.1,
      frictionAir: weaponId === "blaster" ? 0.001 : 0.004,
      label: `proj:${id}`,
      collisionFilter: { category: 0x0004, mask: 0x0001 | 0x0002 },
    });
    Body.setVelocity(body, { x: Math.cos(a) * speed, y: Math.sin(a) * speed });
    World.add(sim.engine.world, body);
    sim.projectiles.set(id, {
      id,
      ownerIdx,
      weapon: weaponId,
      bouncesLeft: cfg.bounces,
      pierceLeft: cfg.pierce,
      spawnedAt: now,
      body,
    });
  }

  sim.pendingEvents.push({ kind: "fire", x: originX, y: originY, weapon: weaponId, at: now });
}

function damageBlock(sim: SiegePhysicsWorld, block: BlockEntity, rawDmg: number, now: number, propagate = true) {
  const mult = now < block.disruptedUntil ? 1.65 : 1;
  const dmg = rawDmg * mult;
  block.hp -= dmg;
  Sleeping.set(block.body, false);

  if (propagate && dmg >= 14) {
    const spread = BLOCK_ASSETS[block.assetId].spreadFactor * dmg;
    const bx = block.body.position.x;
    const by = block.body.position.y;
    for (const other of sim.blocks.values()) {
      if (other.id === block.id) continue;
      const dist = Math.hypot(other.body.position.x - bx, other.body.position.y - by);
      if (dist <= WORLD.gridSize * 2.4) {
        other.hp -= spread * (1 - dist / (WORLD.gridSize * 2.6));
        Sleeping.set(other.body, false);
      }
    }
  }
}

function damageChar(sim: SiegePhysicsWorld, charIdx: 0 | 1, dmg: number, attacker: string, now: number) {
  if (dmg <= 0 || sim.charHp[charIdx]! <= 0) return;
  sim.charHp[charIdx] = Math.max(0, sim.charHp[charIdx]! - dmg);
  sim.chars[charIdx]!.hitAt = now;
  const cb = sim.charBodies[charIdx]!;
  console.log(`[HIT] attacker=${attacker} target=player${charIdx + 1} damage=${dmg} hp_after=${sim.charHp[charIdx]}`);
  sim.pendingEvents.push({ kind: "charHit", x: cb.position.x, y: cb.position.y, at: now });
}

function explodeAt(sim: SiegePhysicsWorld, x: number, y: number, weapon: WeaponId, now: number, skipCharIdx: number = -1) {
  const cfg = WEAPONS[weapon];
  sim.pendingEvents.push({ kind: "explode", x, y, weapon, radius: cfg.blastRadius, at: now });

  for (const b of sim.blocks.values()) {
    const dx = b.body.position.x - x;
    const dy = b.body.position.y - y;
    const dist = Math.hypot(dx, dy);
    if (dist < cfg.blastRadius && dist > 0.1) {
      const falloff = 1 - dist / cfg.blastRadius;
      Sleeping.set(b.body, false);
      Body.applyForce(b.body, b.body.position, {
        x: (dx / dist) * cfg.knockback * falloff,
        y: ((dy / dist) - 0.25) * cfg.knockback * falloff,
      });
      damageBlock(sim, b, cfg.damage * falloff * 0.72, now, false);
      if (cfg.disruptMs > 0) b.disruptedUntil = Math.max(b.disruptedUntil, now + cfg.disruptMs);
    }
  }

  for (const i of [0, 1] as const) {
    if (i === skipCharIdx) continue;
    const cb = sim.charBodies[i]!;
    const dist = Math.hypot(cb.position.x - x, cb.position.y - y);
    if (dist < cfg.blastRadius + WORLD.charW / 2) {
      const falloff = Math.max(0.25, 1 - dist / (cfg.blastRadius + WORLD.charW / 2));
      damageChar(sim, i, Math.max(1, Math.round(cfg.charDamage * falloff)), weapon, now);
    }
  }
}

function handleCollisionPair(sim: SiegePhysicsWorld, bodyA: Matter.Body, bodyB: Matter.Body, now: number) {
  const aLabel = bodyA.label || "";
  const bLabel = bodyB.label || "";

  const isProjA = aLabel.startsWith("proj:");
  const isProjB = bLabel.startsWith("proj:");

  if (isProjA || isProjB) {
    const projBody = isProjA ? bodyA : bodyB;
    const otherBody = isProjA ? bodyB : bodyA;
    const otherLabel = isProjA ? bLabel : aLabel;
    const projId = Number(projBody.label.split(":")[1]);
    const proj = sim.projectiles.get(projId);
    if (!proj) return;

    if (otherLabel === `char:${proj.ownerIdx}` && now - proj.spawnedAt < 250) return;

    const cfg = WEAPONS[proj.weapon];
    const speed = Math.hypot(projBody.velocity.x - otherBody.velocity.x, projBody.velocity.y - otherBody.velocity.y);

    if (otherLabel.startsWith("block:")) {
      const block = sim.blocks.get(Number(otherLabel.split(":")[1]));
      if (block) {
        const impactDmg = cfg.damage * Math.min(1.4, Math.max(0.45, speed / cfg.speed));
        damageBlock(sim, block, impactDmg, now, true);
        if (cfg.disruptMs > 0) block.disruptedUntil = Math.max(block.disruptedUntil, now + cfg.disruptMs);
        sim.pendingEvents.push({ kind: "hit", x: projBody.position.x, y: projBody.position.y, material: block.material, at: now });
      }
      if (proj.pierceLeft > 0 && block && block.hp <= 0) {
        proj.pierceLeft -= 1;
        return;
      }
    } else if (otherLabel.startsWith("char:")) {
      const charIdx = Number(otherLabel.split(":")[1]) as 0 | 1;
      damageChar(sim, charIdx, cfg.charDamage, proj.weapon, now);
      if (proj.bouncesLeft > 0) {
        proj.bouncesLeft -= 1;
        sim.pendingEvents.push({ kind: "bounce", x: projBody.position.x, y: projBody.position.y, at: now });
        return;
      }
      explodeAt(sim, projBody.position.x, projBody.position.y, proj.weapon, now, charIdx);
      removeProjectile(sim, proj.id);
      return;
    }

    if (proj.bouncesLeft > 0) {
      proj.bouncesLeft -= 1;
      sim.pendingEvents.push({ kind: "bounce", x: projBody.position.x, y: projBody.position.y, at: now });
      return;
    }

    explodeAt(sim, projBody.position.x, projBody.position.y, proj.weapon, now);
    removeProjectile(sim, proj.id);
    return;
  }

  // Falling block hitting a character!
  const isCharA = aLabel.startsWith("char:");
  const isCharB = bLabel.startsWith("char:");
  if ((isCharA && bLabel.startsWith("block:")) || (isCharB && aLabel.startsWith("block:"))) {
    const charIdx = Number((isCharA ? aLabel : bLabel).split(":")[1]) as 0 | 1;
    const blockBody = isCharA ? bodyB : bodyA;
    const block = sim.blocks.get(Number(blockBody.label.split(":")[1]));
    const spd = Math.hypot(blockBody.velocity.x, blockBody.velocity.y);
    if (block && spd > 2.5) {
      damageChar(sim, charIdx, Math.max(2, Math.round((spd - 2.0) * block.weight * 1.4)), "falling_block", now);
    }
    return;
  }

  // Block-to-block impact damage
  if (aLabel.startsWith("block:") && bLabel.startsWith("block:")) {
    const relSpeed = Math.hypot(bodyA.velocity.x - bodyB.velocity.x, bodyA.velocity.y - bodyB.velocity.y);
    if (relSpeed > 4.2) {
      const bA = sim.blocks.get(Number(aLabel.split(":")[1]));
      const bB = sim.blocks.get(Number(bLabel.split(":")[1]));
      if (bA && bB) {
        const dmg = (relSpeed - 3.8) * 3.4;
        damageBlock(sim, bA, dmg, now, false);
        damageBlock(sim, bB, dmg, now, false);
      }
    }
  }
}

function removeProjectile(sim: SiegePhysicsWorld, id: number) {
  const proj = sim.projectiles.get(id);
  if (!proj) return;
  World.remove(sim.engine.world, proj.body);
  sim.projectiles.delete(id);
}

export function stepSiegePhysics(sim: SiegePhysicsWorld, dtMs: number, now: number) {
  for (const proj of sim.projectiles.values()) {
    const cfg = WEAPONS[proj.weapon];
    if (cfg.gravityScale !== 1) {
      Body.applyForce(proj.body, proj.body.position, {
        x: 0,
        y: -proj.body.mass * 0.00105 * (1 - cfg.gravityScale),
      });
    }
    if (now - proj.spawnedAt > 7500 || proj.body.position.y > WORLD.height + 120) {
      removeProjectile(sim, proj.id);
    }
  }

  Engine.update(sim.engine, dtMs);

  // Explicit rectangular hitbox overlap check so fast projectiles never tunnel past characters
  for (const proj of Array.from(sim.projectiles.values())) {
    const cfg = WEAPONS[proj.weapon];
    for (const charIdx of [0, 1] as const) {
      if (proj.ownerIdx === charIdx && now - proj.spawnedAt < 250) continue;
      if (sim.charHp[charIdx]! <= 0) continue;
      const ch = sim.chars[charIdx]!;
      const nearestX = Math.max(ch.x - WORLD.charW / 2, Math.min(proj.body.position.x, ch.x + WORLD.charW / 2));
      const nearestY = Math.max(ch.y - WORLD.charH / 2, Math.min(proj.body.position.y, ch.y + WORLD.charH / 2));
      if (Math.hypot(proj.body.position.x - nearestX, proj.body.position.y - nearestY) <= cfg.radius) {
        damageChar(sim, charIdx, cfg.charDamage, proj.weapon, now);
        if (proj.bouncesLeft > 0) {
          proj.bouncesLeft -= 1;
          Body.setVelocity(proj.body, {
            x: -proj.body.velocity.x * 0.85,
            y: -Math.abs(proj.body.velocity.y) - 4,
          });
          sim.pendingEvents.push({ kind: "bounce", x: proj.body.position.x, y: proj.body.position.y, at: now });
        } else {
          explodeAt(sim, proj.body.position.x, proj.body.position.y, proj.weapon, now, charIdx);
          removeProjectile(sim, proj.id);
        }
        break;
      }
    }
  }

  for (const [id, b] of sim.blocks.entries()) {
    if (b.hp <= 0 || b.body.position.y > WORLD.height + 120) {
      sim.pendingEvents.push({
        kind: b.material === "glass" ? "shatter" : "break",
        x: b.body.position.x,
        y: b.body.position.y,
        material: b.material,
        at: now,
      });
      World.remove(sim.engine.world, b.body);
      sim.blocks.delete(id);
    }
  }
}
