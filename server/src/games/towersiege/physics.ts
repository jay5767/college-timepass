import Matter from "matter-js";
import {
  DECO_ITEMS,
  MATERIALS,
  WEAPONS,
  WORLD,
  type BlockMaterial,
  type DecoType,
  type WeaponId,
} from "./config.js";

const { Bodies, Body, Engine, Events, Sleeping, World } = Matter;

export interface BlockEntity {
  id: number;
  ownerIdx: 0 | 1;
  material: BlockMaterial;
  w: number;
  h: number;
  hp: number;
  maxHp: number;
  disruptedUntil: number;
  body: Matter.Body;
}

export interface DecoEntity {
  id: number;
  ownerIdx: 0 | 1;
  deco: DecoType;
  w: number;
  h: number;
  hp: number;
  body: Matter.Body;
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

export interface SiegePhysicsWorld {
  engine: Matter.Engine;
  blocks: Map<number, BlockEntity>;
  decos: Map<number, DecoEntity>;
  projectiles: Map<number, ProjectileEntity>;
  charBodies: [Matter.Body, Matter.Body];
  charHp: [number, number];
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

  const p1Char = Bodies.circle(WORLD.p1CharX, WORLD.charY, WORLD.charRadius, {
    isStatic: true,
    label: "char:0",
    collisionFilter: { category: 0x0002, mask: 0x0001 | 0x0004 },
  });
  const p2Char = Bodies.circle(WORLD.p2CharX, WORLD.charY, WORLD.charRadius, {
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

export function canPlaceBlock(
  sim: SiegePhysicsWorld,
  ownerIdx: 0 | 1,
  material: BlockMaterial,
  x: number,
  y: number,
  rotated: boolean
): { ok: boolean; w: number; h: number; gx: number; gy: number; error?: string } {
  const cfg = MATERIALS[material];
  const w = rotated ? cfg.height : cfg.width;
  const h = rotated ? cfg.width : cfg.height;
  const gx = Math.round(x / (WORLD.gridSize / 2)) * (WORLD.gridSize / 2);
  const gy = Math.round(y / (WORLD.gridSize / 2)) * (WORLD.gridSize / 2);

  const zone = getZone(ownerIdx);
  if (gx - w / 2 < zone.minX || gx + w / 2 > zone.maxX || gy - h / 2 < zone.minY || gy + h / 2 > zone.maxY) {
    return { ok: false, w, h, gx, gy, error: "Outside build zone" };
  }

  // Keep character hitbox clear
  const charX = ownerIdx === 0 ? WORLD.p1CharX : WORLD.p2CharX;
  const charY = WORLD.charY;
  if (
    Math.abs(gx - charX) < w / 2 + WORLD.charRadius + 4 &&
    Math.abs(gy - charY) < h / 2 + WORLD.charRadius + 4
  ) {
    return { ok: false, w, h, gx, gy, error: "Too close to character" };
  }

  // Overlap check with existing blocks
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
  material: BlockMaterial,
  x: number,
  y: number,
  rotated: boolean
): BlockEntity | null {
  const check = canPlaceBlock(sim, ownerIdx, material, x, y, rotated);
  if (!check.ok) return null;

  const cfg = MATERIALS[material];
  const id = sim.nextId++;
  const body = Bodies.rectangle(check.gx, check.gy, check.w, check.h, {
    isStatic: true,
    density: cfg.density,
    friction: cfg.friction,
    restitution: cfg.restitution,
    frictionAir: 0.01,
    sleepThreshold: 45,
    label: `block:${id}`,
    collisionFilter: { category: 0x0001, mask: 0x0001 | 0x0002 | 0x0004 },
  });

  World.add(sim.engine.world, body);
  const entity: BlockEntity = {
    id,
    ownerIdx,
    material,
    w: check.w,
    h: check.h,
    hp: cfg.hp,
    maxHp: cfg.hp,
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
  const gx = Math.max(zone.minX + cfg.width / 2, Math.min(zone.maxX - cfg.width / 2, Math.round(x / 20) * 20));
  const gy = Math.max(zone.minY + cfg.height / 2, Math.min(zone.maxY - cfg.height / 2, Math.round(y / 20) * 20));

  const id = sim.nextId++;
  const body = Bodies.rectangle(gx, gy, cfg.width, cfg.height, {
    isStatic: true,
    isSensor: true,
    density: 0.0006,
    friction: 0.5,
    label: `deco:${id}`,
    collisionFilter: { category: 0x0008, mask: 0x0001 | 0x0004 },
  });
  World.add(sim.engine.world, body);
  const entity: DecoEntity = { id, ownerIdx, deco, w: cfg.width, h: cfg.height, hp: 12, body };
  sim.decos.set(id, entity);
  return entity;
}

export function removeAtPoint(sim: SiegePhysicsWorld, ownerIdx: 0 | 1, x: number, y: number): BlockMaterial | DecoType | null {
  for (const [id, b] of sim.blocks.entries()) {
    if (b.ownerIdx !== ownerIdx) continue;
    if (Math.abs(x - b.body.position.x) <= b.w / 2 + 4 && Math.abs(y - b.body.position.y) <= b.h / 2 + 4) {
      World.remove(sim.engine.world, b.body);
      sim.blocks.delete(id);
      return b.material;
    }
  }
  for (const [id, d] of sim.decos.entries()) {
    if (d.ownerIdx !== ownerIdx) continue;
    if (Math.abs(x - d.body.position.x) <= d.w / 2 + 6 && Math.abs(y - d.body.position.y) <= d.h / 2 + 6) {
      World.remove(sim.engine.world, d.body);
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
  for (const d of sim.decos.values()) {
    Body.setStatic(d.body, false);
    d.body.isSensor = false;
    Sleeping.set(d.body, false);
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
  const originX = ownerIdx === 0 ? WORLD.p1CharX + 26 : WORLD.p2CharX - 26;
  const originY = WORLD.charY - 12;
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
      collisionFilter: { category: 0x0004, mask: 0x0001 | 0x0002 | 0x0008 },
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

  sim.pendingEvents.push({
    kind: "fire",
    x: originX,
    y: originY,
    weapon: weaponId,
    at: now,
  });
}

function damageBlock(sim: SiegePhysicsWorld, block: BlockEntity, rawDmg: number, now: number, propagate = true) {
  const mult = now < block.disruptedUntil ? 1.65 : 1;
  const dmg = rawDmg * mult;
  block.hp -= dmg;
  Sleeping.set(block.body, false);

  if (propagate && dmg >= 14) {
    const spread = MATERIALS[block.material].spreadFactor * dmg;
    const bx = block.body.position.x;
    const by = block.body.position.y;
    for (const other of sim.blocks.values()) {
      if (other.id === block.id) continue;
      const dist = Math.hypot(other.body.position.x - bx, other.body.position.y - by);
      if (dist <= WORLD.gridSize * 2.1) {
        other.hp -= spread * (1 - dist / (WORLD.gridSize * 2.3));
        Sleeping.set(other.body, false);
      }
    }
  }
}

function explodeAt(sim: SiegePhysicsWorld, x: number, y: number, weapon: WeaponId, now: number) {
  const cfg = WEAPONS[weapon];
  sim.pendingEvents.push({
    kind: "explode",
    x,
    y,
    weapon,
    radius: cfg.blastRadius,
    at: now,
  });

  // Wake & push blocks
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
      if (cfg.disruptMs > 0) {
        b.disruptedUntil = Math.max(b.disruptedUntil, now + cfg.disruptMs);
      }
    }
  }

  // Damage characters within blast radius
  for (let i = 0; i < 2; i++) {
    const cb = sim.charBodies[i]!;
    const dist = Math.hypot(cb.position.x - x, cb.position.y - y);
    if (dist < cfg.blastRadius + WORLD.charRadius) {
      const falloff = Math.max(0.25, 1 - dist / (cfg.blastRadius + WORLD.charRadius));
      const dmg = Math.round(cfg.damage * falloff * 0.65);
      sim.charHp[i] = Math.max(0, sim.charHp[i]! - dmg);
      sim.pendingEvents.push({ kind: "charHit", x: cb.position.x, y: cb.position.y, at: now });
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

    // Ignore hitting own character immediately on launch
    if (otherLabel === `char:${proj.ownerIdx}` && now - proj.spawnedAt < 250) return;

    const cfg = WEAPONS[proj.weapon];
    const relVx = projBody.velocity.x - otherBody.velocity.x;
    const relVy = projBody.velocity.y - otherBody.velocity.y;
    const speed = Math.hypot(relVx, relVy);

    if (otherLabel.startsWith("block:")) {
      const blockId = Number(otherLabel.split(":")[1]);
      const block = sim.blocks.get(blockId);
      if (block) {
        const impactDmg = cfg.damage * Math.min(1.4, Math.max(0.45, speed / cfg.speed));
        damageBlock(sim, block, impactDmg, now, true);
        if (cfg.disruptMs > 0) {
          block.disruptedUntil = Math.max(block.disruptedUntil, now + cfg.disruptMs);
        }
        sim.pendingEvents.push({
          kind: "hit",
          x: projBody.position.x,
          y: projBody.position.y,
          material: block.material,
          at: now,
        });
      }
      if (proj.pierceLeft > 0 && block && block.hp <= 0) {
        proj.pierceLeft -= 1;
        return;
      }
    } else if (otherLabel.startsWith("char:")) {
      const charIdx = Number(otherLabel.split(":")[1]) as 0 | 1;
      const directDmg = Math.round(cfg.damage * 0.9);
      sim.charHp[charIdx] = Math.max(0, sim.charHp[charIdx]! - directDmg);
      sim.pendingEvents.push({ kind: "charHit", x: otherBody.position.x, y: otherBody.position.y, at: now });
      explodeAt(sim, projBody.position.x, projBody.position.y, proj.weapon, now);
      removeProjectile(sim, proj.id);
      return;
    } else if (otherLabel.startsWith("deco:")) {
      const decoId = Number(otherLabel.split(":")[1]);
      const deco = sim.decos.get(decoId);
      if (deco) deco.hp = 0;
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

  // Block-to-block or falling block-to-character impact damage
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
  // Custom gravity scaling for projectiles like Energy Blaster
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

  // Clean up destroyed blocks & decos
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
  for (const [id, d] of sim.decos.entries()) {
    if (d.hp <= 0 || d.body.position.y > WORLD.height + 120) {
      World.remove(sim.engine.world, d.body);
      sim.decos.delete(id);
    }
  }
}
