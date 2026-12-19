import type {
  AgarCell,
  AgarEjectedMass,
  AgarFoodPellet,
  AgarGameState,
  AgarPlayerState,
  AgarVirus,
} from "./types.js";

export const CELL_RADIUS_SCALE = 8;
export const START_MASS = 20;
export const MIN_SPLIT_MASS = 36;
export const MIN_EJECT_MASS = 32;
export const EJECT_COST_MASS = 12;
export const EJECT_PELLET_MASS = 10;
export const VIRUS_BASE_MASS = 85;
export const FOOD_RADIUS = 5;
export const FOOD_MASS = 1;

export const AGAR_COLORS = [
  "#06b6d4",
  "#3b82f6",
  "#8b5cf6",
  "#ec4899",
  "#f43f5e",
  "#f97316",
  "#eab308",
  "#10b981",
  "#14b8a6",
  "#6366f1",
] as const;

export const PELLET_COLORS = [
  "#f59e0b",
  "#10b981",
  "#06b6d4",
  "#ec4899",
  "#8b5cf6",
  "#f43f5e",
  "#3b82f6",
  "#84cc16",
] as const;

/** r = sqrt(m / pi) * scale keeps cell area directly proportional to mass. */
export function massToRadius(mass: number): number {
  return Math.sqrt(Math.max(1, mass) / Math.PI) * CELL_RADIUS_SCALE;
}

/** speed = K / r^0.4 so small cells outrun giant cells smoothly. */
export function radiusToSpeed(radius: number, k = 720): number {
  return k / Math.pow(Math.max(8, radius), 0.4);
}

/** Circular collision check reused across pellets, ejects, viruses, and player cells. */
export function isColliding(
  a: { x: number; y: number; radius: number },
  b: { x: number; y: number; radius: number }
): boolean {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const distSq = dx * dx + dy * dy;
  const sumR = a.radius + b.radius;
  return distSq < sumR * sumR;
}

/** Deep-overlap consumption check + mass EAT_RATIO threshold. */
export function canConsumeCell(
  predator: { x: number; y: number; radius: number; mass: number },
  prey: { x: number; y: number; radius: number; mass: number },
  eatRatio: number
): boolean {
  if (predator.mass <= prey.mass * eatRatio) return false;
  const dx = predator.x - prey.x;
  const dy = predator.y - prey.y;
  const dist = Math.hypot(dx, dy);
  // Require meaningful overlap so grazing edges don't insta-kill
  return dist < Math.max(predator.radius * 0.85, predator.radius + prey.radius * 0.35);
}

export function totalPlayerMass(player: AgarPlayerState): number {
  let sum = 0;
  for (const c of player.cells) sum += c.mass;
  return sum;
}

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function nextId(state: AgarGameState, prefix: string): string {
  state.nextEntityId += 1;
  return `${prefix}_${state.nextEntityId}`;
}

export function spawnRandomFood(state: AgarGameState): AgarFoodPellet {
  const pad = 28;
  const x = pad + Math.random() * (state.settings.arenaSize - pad * 2);
  const y = pad + Math.random() * (state.settings.arenaSize - pad * 2);
  const color = PELLET_COLORS[Math.floor(Math.random() * PELLET_COLORS.length)]!;
  return {
    id: nextId(state, "f"),
    x,
    y,
    radius: FOOD_RADIUS,
    mass: FOOD_MASS,
    color,
  };
}

export function spawnVirus(state: AgarGameState, x?: number, y?: number): AgarVirus {
  const radius = massToRadius(VIRUS_BASE_MASS);
  const pad = radius + 40;
  const vx = x ?? pad + Math.random() * (state.settings.arenaSize - pad * 2);
  const vy = y ?? pad + Math.random() * (state.settings.arenaSize - pad * 2);
  return {
    id: nextId(state, "v"),
    x: clamp(vx, radius, state.settings.arenaSize - radius),
    y: clamp(vy, radius, state.settings.arenaSize - radius),
    vx: 0,
    vy: 0,
    radius,
    mass: VIRUS_BASE_MASS,
    feeds: 0,
  };
}

export function spawnPlayerCell(
  state: AgarGameState,
  player: AgarPlayerState,
  now: number
): void {
  const radius = massToRadius(START_MASS);
  const pad = radius + 60;
  let bestX = pad + Math.random() * (state.settings.arenaSize - pad * 2);
  let bestY = pad + Math.random() * (state.settings.arenaSize - pad * 2);

  // Pick safest spawn spot away from large predators & viruses
  let bestScore = -1;
  for (let attempt = 0; attempt < 8; attempt++) {
    const cx = pad + Math.random() * (state.settings.arenaSize - pad * 2);
    const cy = pad + Math.random() * (state.settings.arenaSize - pad * 2);
    let minClearance = Infinity;
    for (const p of Object.values(state.players)) {
      if (p.playerId === player.playerId || !p.alive) continue;
      for (const c of p.cells) {
        const d = Math.hypot(cx - c.x, cy - c.y) - c.radius;
        if (d < minClearance) minClearance = d;
      }
    }
    for (const v of state.viruses) {
      const d = Math.hypot(cx - v.x, cy - v.y) - v.radius;
      if (d < minClearance) minClearance = d;
    }
    if (minClearance > bestScore) {
      bestScore = minClearance;
      bestX = cx;
      bestY = cy;
    }
  }

  player.cells = [
    {
      id: nextId(state, "c"),
      ownerId: player.playerId,
      x: bestX,
      y: bestY,
      vx: 0,
      vy: 0,
      mass: START_MASS,
      radius,
      mergeAt: now,
    },
  ];
  player.alive = true;
  player.respawnAt = null;
  player.targetX = bestX;
  player.targetY = bestY;
  player.peakMass = Math.max(player.peakMass, START_MASS);
}

/** Space: split eligible cells toward the player's cursor up to maxCells. */
export function splitPlayerCells(
  state: AgarGameState,
  player: AgarPlayerState,
  now: number
): boolean {
  if (!player.alive || player.cells.length >= state.settings.maxCells) {
    return false;
  }

  const snapshot = [...player.cells];
  let didSplit = false;

  for (const cell of snapshot) {
    if (player.cells.length >= state.settings.maxCells) break;
    if (cell.mass < MIN_SPLIT_MASS) continue;

    const halfMass = Math.floor((cell.mass / 2) * 10) / 10;
    const newRadius = massToRadius(halfMass);
    cell.mass = halfMass;
    cell.radius = newRadius;

    let dx = player.targetX - cell.x;
    let dy = player.targetY - cell.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 0.001) {
      dx /= dist;
      dy /= dist;
    } else {
      dx = 1;
      dy = 0;
    }

    const mergeDelayMs = 11_000 + halfMass * 20;
    cell.mergeAt = now + mergeDelayMs;

    const launchSpeed = 620;
    const spawned: AgarCell = {
      id: nextId(state, "c"),
      ownerId: player.playerId,
      x: clamp(
        cell.x + dx * (newRadius * 1.4),
        newRadius,
        state.settings.arenaSize - newRadius
      ),
      y: clamp(
        cell.y + dy * (newRadius * 1.4),
        newRadius,
        state.settings.arenaSize - newRadius
      ),
      vx: dx * launchSpeed,
      vy: dy * launchSpeed,
      mass: halfMass,
      radius: newRadius,
      mergeAt: now + mergeDelayMs,
    };

    player.cells.push(spawned);
    didSplit = true;
  }

  return didSplit;
}

/** W: eject small mass pellets forward from eligible cells. */
export function ejectPlayerMass(
  state: AgarGameState,
  player: AgarPlayerState,
  now: number
): boolean {
  if (!player.alive) return false;
  let didEject = false;

  for (const cell of player.cells) {
    if (cell.mass < MIN_EJECT_MASS) continue;

    cell.mass = Math.max(START_MASS, cell.mass - EJECT_COST_MASS);
    cell.radius = massToRadius(cell.mass);

    let dx = player.targetX - cell.x;
    let dy = player.targetY - cell.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 0.001) {
      dx /= dist;
      dy /= dist;
    } else {
      dx = 1;
      dy = 0;
    }

    const pelletRadius = massToRadius(EJECT_PELLET_MASS);
    const speed = 560;
    const pellet: AgarEjectedMass = {
      id: nextId(state, "e"),
      ownerId: player.playerId,
      x: clamp(
        cell.x + dx * (cell.radius + pelletRadius + 2),
        pelletRadius,
        state.settings.arenaSize - pelletRadius
      ),
      y: clamp(
        cell.y + dy * (cell.radius + pelletRadius + 2),
        pelletRadius,
        state.settings.arenaSize - pelletRadius
      ),
      vx: dx * speed,
      vy: dy * speed,
      radius: pelletRadius,
      mass: EJECT_PELLET_MASS,
      color: player.color,
      graceUntil: now + 420,
    };

    state.ejects.push(pellet);
    didEject = true;
  }

  return didEject;
}

function addArenaLog(state: AgarGameState, text: string, now: number): void {
  state.recentEvents.unshift({
    id: nextId(state, "ev"),
    text,
    at: now,
  });
  if (state.recentEvents.length > 8) {
    state.recentEvents.length = 8;
  }
}

function updateBotTargets(state: AgarGameState, now: number): void {
  const allPlayers = Object.values(state.players);
  for (const bot of allPlayers) {
    if (!bot.isBot || !bot.alive || bot.cells.length === 0) continue;
    if (bot.lastBotDecisionAt && now - bot.lastBotDecisionAt < 180) continue;
    bot.lastBotDecisionAt = now;

    // Anchor around largest bot cell
    const main = [...bot.cells].sort((a, b) => b.mass - a.mass)[0]!;
    let fleeX = 0;
    let fleeY = 0;
    let hasThreat = false;

    let preyTarget: { x: number; y: number; dist: number; mass: number } | null = null;

    for (const other of allPlayers) {
      if (other.playerId === bot.playerId || !other.alive) continue;
      for (const oc of other.cells) {
        const d = Math.hypot(oc.x - main.x, oc.y - main.y);
        if (d > 550) continue;
        if (oc.mass > main.mass * state.settings.eatRatio) {
          hasThreat = true;
          const weight = 1 / Math.max(20, d);
          fleeX += (main.x - oc.x) * weight;
          fleeY += (main.y - oc.y) * weight;
        } else if (main.mass > oc.mass * state.settings.eatRatio) {
          if (!preyTarget || d < preyTarget.dist) {
            preyTarget = { x: oc.x, y: oc.y, dist: d, mass: oc.mass };
          }
        }
      }
    }

    if (hasThreat) {
      bot.targetX = clamp(main.x + fleeX * 300, 40, state.settings.arenaSize - 40);
      bot.targetY = clamp(main.y + fleeY * 300, 40, state.settings.arenaSize - 40);
      continue;
    }

    if (preyTarget) {
      bot.targetX = preyTarget.x;
      bot.targetY = preyTarget.y;
      if (
        preyTarget.dist < main.radius * 3.5 &&
        main.mass >= MIN_SPLIT_MASS * 1.4 &&
        main.mass / 2 > preyTarget.mass * state.settings.eatRatio &&
        bot.cells.length < Math.min(2, state.settings.maxCells) &&
        Math.random() < 0.25
      ) {
        splitPlayerCells(state, bot, now);
      }
      continue;
    }

    // Otherwise seek nearest food pellet or center drift
    let bestFood: AgarFoodPellet | null = null;
    let bestDistSq = Infinity;
    for (let i = 0; i < state.foods.length; i += 2) {
      const f = state.foods[i]!;
      const dSq = (f.x - main.x) ** 2 + (f.y - main.y) ** 2;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestFood = f;
      }
    }

    if (bestFood) {
      bot.targetX = bestFood.x;
      bot.targetY = bestFood.y;
    }
  }
}

/** Advances arena simulation by dtSec: movement, collisions, eating, viruses, merging, respawns. */
export function stepArenaPhysics(
  state: AgarGameState,
  dtSec: number,
  now: number
): void {
  const arenaSize = state.settings.arenaSize;
  const playersList = Object.values(state.players);

  // 0. Bot decisions & timed respawns
  updateBotTargets(state, now);
  if (state.settings.mode === "timed") {
    for (const p of playersList) {
      if (!p.alive && p.respawnAt !== null && now >= p.respawnAt) {
        spawnPlayerCell(state, p, now);
      }
    }
  }

  // 1. Move cells toward mouse target + apply split velocity impulse + arena clamp
  const damp = Math.pow(0.06, dtSec);
  for (const player of playersList) {
    if (!player.alive) continue;
    for (const cell of player.cells) {
      const dx = player.targetX - cell.x;
      const dy = player.targetY - cell.y;
      const distance = Math.hypot(dx, dy);
      const speed = radiusToSpeed(cell.radius, state.settings.speedConstant);

      if (distance > 1) {
        const moveStep = Math.min(distance, speed * dtSec);
        cell.x += (dx / distance) * moveStep;
        cell.y += (dy / distance) * moveStep;
      }

      if (Math.abs(cell.vx) > 0.5 || Math.abs(cell.vy) > 0.5) {
        cell.x += cell.vx * dtSec;
        cell.y += cell.vy * dtSec;
        cell.vx *= damp;
        cell.vy *= damp;
      } else {
        cell.vx = 0;
        cell.vy = 0;
      }

      cell.x = clamp(cell.x, cell.radius, arenaSize - cell.radius);
      cell.y = clamp(cell.y, cell.radius, arenaSize - cell.radius);
    }

    // Sibling separation or merge
    for (let i = 0; i < player.cells.length; i++) {
      const a = player.cells[i]!;
      for (let j = i + 1; j < player.cells.length; j++) {
        const b = player.cells[j]!;
        if (!a || !b) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy);
        const minSum = a.radius + b.radius;

        if (now >= a.mergeAt && now >= b.mergeAt) {
          if (dist < Math.max(a.radius, b.radius) + Math.min(a.radius, b.radius) * 0.4) {
            a.mass += b.mass;
            a.radius = massToRadius(a.mass);
            player.cells.splice(j, 1);
            j--;
            continue;
          }
        } else if (dist > 0.001 && dist < minSum) {
          const push = (minSum - dist) * 0.45;
          const nx = dx / dist;
          const ny = dy / dist;
          a.x = clamp(a.x - nx * push, a.radius, arenaSize - a.radius);
          a.y = clamp(a.y - ny * push, a.radius, arenaSize - a.radius);
          b.x = clamp(b.x + nx * push, b.radius, arenaSize - b.radius);
          b.y = clamp(b.y + ny * push, b.radius, arenaSize - b.radius);
        }
      }
    }
  }

  // 2. Move ejected mass pellets + viruses
  for (const e of state.ejects) {
    if (Math.abs(e.vx) > 0.5 || Math.abs(e.vy) > 0.5) {
      e.x = clamp(e.x + e.vx * dtSec, e.radius, arenaSize - e.radius);
      e.y = clamp(e.y + e.vy * dtSec, e.radius, arenaSize - e.radius);
      e.vx *= damp;
      e.vy *= damp;
    }
  }
  for (const v of state.viruses) {
    if (Math.abs(v.vx) > 0.5 || Math.abs(v.vy) > 0.5) {
      v.x = clamp(v.x + v.vx * dtSec, v.radius, arenaSize - v.radius);
      v.y = clamp(v.y + v.vy * dtSec, v.radius, arenaSize - v.radius);
      v.vx *= damp;
      v.vy *= damp;
    }
  }

  // 3. Food pellet consumption & instant respawn
  for (const player of playersList) {
    if (!player.alive) continue;
    for (const cell of player.cells) {
      for (let fIdx = state.foods.length - 1; fIdx >= 0; fIdx--) {
        const food = state.foods[fIdx]!;
        if (isColliding(cell, food)) {
          cell.mass += food.mass;
          cell.radius = massToRadius(cell.mass);
          player.pelletsEaten += 1;
          state.foods[fIdx] = spawnRandomFood(state);
        }
      }
    }
  }

  // 4. Ejected mass consumption (by players or feeding viruses)
  for (let eIdx = state.ejects.length - 1; eIdx >= 0; eIdx--) {
    const eject = state.ejects[eIdx]!;
    let consumed = false;

    if (state.settings.virusesEnabled) {
      for (let vIdx = 0; vIdx < state.viruses.length; vIdx++) {
        const virus = state.viruses[vIdx]!;
        if (isColliding(virus, eject)) {
          virus.feeds += 1;
          virus.mass += eject.mass;
          virus.radius = massToRadius(virus.mass);
          consumed = true;
          if (virus.feeds >= 5 && state.viruses.length < 18) {
            virus.feeds = 0;
            virus.mass = VIRUS_BASE_MASS;
            virus.radius = massToRadius(VIRUS_BASE_MASS);
            const speed = Math.hypot(eject.vx, eject.vy) || 1;
            const nx = eject.vx / speed;
            const ny = eject.vy / speed;
            const shot = spawnVirus(
              state,
              virus.x + nx * virus.radius * 1.5,
              virus.y + ny * virus.radius * 1.5
            );
            shot.vx = nx * 520;
            shot.vy = ny * 520;
            state.viruses.push(shot);
          }
          break;
        }
      }
    }

    if (!consumed) {
      for (const player of playersList) {
        if (!player.alive) continue;
        for (const cell of player.cells) {
          if (eject.ownerId === player.playerId && now < eject.graceUntil) continue;
          if (isColliding(cell, eject)) {
            cell.mass += eject.mass;
            cell.radius = massToRadius(cell.mass);
            consumed = true;
            break;
          }
        }
        if (consumed) break;
      }
    }

    if (consumed) {
      state.ejects.splice(eIdx, 1);
    }
  }

  // 5. Virus collision with oversized cells -> pops cell into smaller pieces
  if (state.settings.virusesEnabled) {
    for (let vIdx = state.viruses.length - 1; vIdx >= 0; vIdx--) {
      const virus = state.viruses[vIdx]!;
      let popped = false;

      for (const player of playersList) {
        if (!player.alive) continue;
        for (let cIdx = 0; cIdx < player.cells.length; cIdx++) {
          const cell = player.cells[cIdx]!;
          if (cell.mass > virus.mass * 1.15 && isColliding(cell, virus)) {
            const pieces = Math.min(4, Math.max(2, state.settings.maxCells - player.cells.length + 1));
            const totalAfter = cell.mass + Math.round(virus.mass * 0.4);
            const eachMass = Math.max(START_MASS, Math.floor((totalAfter / pieces) * 10) / 10);
            const eachRadius = massToRadius(eachMass);
            const mergeAt = now + 12_000;

            cell.mass = eachMass;
            cell.radius = eachRadius;
            cell.mergeAt = mergeAt;

            for (let p = 1; p < pieces; p++) {
              const ang = (p / pieces) * Math.PI * 2;
              player.cells.push({
                id: nextId(state, "c"),
                ownerId: player.playerId,
                x: clamp(cell.x + Math.cos(ang) * eachRadius, eachRadius, arenaSize - eachRadius),
                y: clamp(cell.y + Math.sin(ang) * eachRadius, eachRadius, arenaSize - eachRadius),
                vx: Math.cos(ang) * 440,
                vy: Math.sin(ang) * 440,
                mass: eachMass,
                radius: eachRadius,
                mergeAt,
              });
            }

            state.viruses[vIdx] = spawnVirus(state);
            addArenaLog(state, `${player.nickname} popped on a virus!`, now);
            popped = true;
            break;
          }
        }
        if (popped) break;
      }
    }
  }

  // 6. Player vs Player cell eating
  const allCells: AgarCell[] = [];
  for (const p of playersList) {
    if (p.alive) allCells.push(...p.cells);
  }
  allCells.sort((a, b) => b.mass - a.mass);

  const eatenIds = new Set<string>();
  for (let i = 0; i < allCells.length; i++) {
    const big = allCells[i]!;
    if (eatenIds.has(big.id)) continue;

    for (let j = i + 1; j < allCells.length; j++) {
      const small = allCells[j]!;
      if (eatenIds.has(small.id) || big.ownerId === small.ownerId) continue;

      if (canConsumeCell(big, small, state.settings.eatRatio)) {
        big.mass += small.mass;
        big.radius = massToRadius(big.mass);
        eatenIds.add(small.id);

        const predator = state.players[big.ownerId];
        const prey = state.players[small.ownerId];
        if (predator) predator.kills += 1;
        if (prey) {
          addArenaLog(
            state,
            `${predator?.nickname ?? "Someone"} absorbed ${prey.nickname}!`,
            now
          );
        }
      }
    }
  }

  if (eatenIds.size > 0) {
    for (const p of playersList) {
      if (!p.alive) continue;
      p.cells = p.cells.filter((c) => !eatenIds.has(c.id));
      if (p.cells.length === 0) {
        p.alive = false;
        if (state.settings.mode === "survival") {
          p.eliminated = true;
          p.respawnAt = null;
        } else {
          p.respawnAt = now + 2500;
        }
      }
    }
  }

  // 7. Update peak mass tracker
  for (const p of playersList) {
    if (!p.alive) continue;
    const total = Math.round(totalPlayerMass(p));
    if (total > p.peakMass) p.peakMass = total;
  }
}
