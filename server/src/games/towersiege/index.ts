import type { GameMeta, GameRankingEntry, GameResultSummary } from "@ctp/shared";
import type { z } from "zod";
import type { ServerGameModule } from "../../core/GameRegistry.js";
import {
  DEFAULT_TOWER_SIEGE_SETTINGS,
  DECO_ITEMS,
  MATERIALS,
  WEAPONS,
  WORLD,
  buildInventory,
  towerSiegeSettingsSchema,
  type BlockMaterial,
  type DecoType,
  type TowerSiegeSettings,
  type WeaponId,
} from "./config.js";
import {
  addBlock,
  addDeco,
  createSiegeWorld,
  removeAtPoint,
  spawnWeaponShot,
  stepSiegePhysics,
  unlockPhysicsForCombat,
  type SiegeEvent,
  type SiegePhysicsWorld,
} from "./physics.js";

const META: GameMeta = {
  id: "tower-siege",
  name: "Tower Siege",
  description:
    "Build protective 2D pixel-art block fortresses, then fire 6 physics-driven siege weapons to knock out your opponent!",
  minPlayers: 1,
  maxPlayers: 2,
  soloAllowed: true,
  howToPlay: {
    summary:
      "Build a protective tower around your character using Wood, Stone, Concrete, Brick, Steel, and Glass blocks, then blast through your opponent's fortress in Combat Phase.",
    steps: [
      "Build Phase: Left-click/tap to snap blocks onto your side of the grid, right-click to remove, press R to rotate, and click Finished Building when ready.",
      "Combat Phase: Select from 6 weapons (keys 1-6), aim from your character with mouse or touch drag, and fire!",
      "Win by knocking out the enemy character (0 HP) or having more HP when the combat timer expires.",
    ],
  },
  settingsSchema: [],
  defaultSettings: DEFAULT_TOWER_SIEGE_SETTINGS,
  implemented: true,
};

export interface SiegeSeat {
  playerId: string;
  nickname: string;
  isBot: boolean;
  connected: boolean;
  inventory: Record<BlockMaterial, number>;
  decoInventory: Record<DecoType, number>;
  finishedBuild: boolean;
  nextFireAt: number;
  lastShotAt: number;
}

export interface TowerSiegeState {
  settings: TowerSiegeSettings;
  phase: "BUILD" | "COMBAT" | "GAMEOVER";
  phaseEndsAt: number;
  activeTurnIdx: 0 | 1;
  turnEndsAt: number;
  seats: [SiegeSeat, SiegeSeat];
  sim: SiegePhysicsWorld;
  lastTickAt: number;
  accMs: number;
  recentEvents: SiegeEvent[];
  botBuildStep: number;
  nextBotActionAt: number;
}

function buildPresetBotFort(sim: SiegePhysicsWorld, seat: SiegeSeat, step: number): boolean {
  const cx = WORLD.p2CharX;
  const g = WORLD.groundY;
  const plan: Array<{ mat: BlockMaterial; x: number; y: number; rot: boolean }> = [
    { mat: "stone", x: cx - 100, y: g - 20, rot: false },
    { mat: "concrete", x: cx - 60, y: g - 40, rot: false },
    { mat: "brick", x: cx - 100, y: g - 60, rot: false },
    { mat: "steel", x: cx - 140, y: g - 20, rot: false },
    { mat: "steel", x: cx - 140, y: g - 60, rot: false },
    { mat: "wood", x: cx - 60, y: g - 100, rot: false },
    { mat: "brick", x: cx - 100, y: g - 100, rot: false },
    { mat: "wood", x: cx, y: g - 140, rot: false },
    { mat: "stone", x: cx + 80, y: g - 20, rot: false },
    { mat: "concrete", x: cx + 80, y: g - 80, rot: false },
    { mat: "glass", x: cx - 100, y: g - 160, rot: false },
    { mat: "wood", x: cx - 40, y: g - 180, rot: false },
  ];
  if (step >= plan.length) return false;
  const item = plan[step]!;
  if (seat.inventory[item.mat] > 0) {
    const placed = addBlock(sim, 1, item.mat, item.x, item.y, item.rot);
    if (placed) seat.inventory[item.mat] -= 1;
  }
  return step + 1 < plan.length;
}

function enterCombatPhase(state: TowerSiegeState, now: number) {
  state.phase = "COMBAT";
  state.phaseEndsAt = now + state.settings.combatDurationSec * 1000;
  state.activeTurnIdx = 0;
  state.turnEndsAt = now + 15000;
  unlockPhysicsForCombat(state.sim);
  state.nextBotActionAt = now + 1800;
}

function buildResults(state: TowerSiegeState): GameResultSummary {
  const hp0 = state.sim.charHp[0];
  const hp1 = state.sim.charHp[1];
  const rankings: GameRankingEntry[] = [0, 1]
    .map((idx) => ({
      playerId: state.seats[idx]!.playerId,
      nickname: state.seats[idx]!.nickname,
      score: state.sim.charHp[idx]!,
      rank: 1,
      isWinner: false,
      stats: `${state.sim.charHp[idx]!} HP left`,
    }))
    .sort((a, b) => b.score - a.score);

  const top = rankings[0]!.score;
  const isDraw = hp0 === hp1;
  rankings.forEach((r, i) => {
    r.rank = isDraw ? 1 : i + 1;
    r.isWinner = r.score === top;
  });

  return {
    gameId: "tower-siege",
    rankings,
    awards: [],
    summaryNote: isDraw
      ? `Draw! Both commanders finished with ${hp0} HP.`
      : `${rankings[0]!.nickname} wins the siege (${hp0} vs ${hp1} HP)!`,
  };
}

function getSeatIndex(state: TowerSiegeState, playerId: string): 0 | 1 | -1 {
  if (state.seats[0].playerId === playerId) return 0;
  if (state.seats[1].playerId === playerId) return 1;
  return -1;
}

export const towerSiegeServerModule: ServerGameModule<TowerSiegeState, TowerSiegeSettings> = {
  meta: META,
  settingsSchema: towerSiegeSettingsSchema as unknown as z.ZodType<TowerSiegeSettings>,
  defaultSettings: DEFAULT_TOWER_SIEGE_SETTINGS,

  initGame(players, settings, now) {
    const inv0 = buildInventory(settings.inventoryScale);
    const inv1 = buildInventory(settings.inventoryScale);
    const deco0 = {
      lantern: DECO_ITEMS.lantern.baseCount,
      flag: DECO_ITEMS.flag.baseCount,
      crate: DECO_ITEMS.crate.baseCount,
      barrel: DECO_ITEMS.barrel.baseCount,
    };
    const deco1 = { ...deco0 };

    const p0 = players[0]!;
    const p1 = players[1];

    const seat0: SiegeSeat = {
      playerId: p0.id,
      nickname: p0.nickname,
      isBot: false,
      connected: true,
      inventory: inv0,
      decoInventory: deco0,
      finishedBuild: false,
      nextFireAt: 0,
      lastShotAt: 0,
    };
    const seat1: SiegeSeat = {
      playerId: p1?.id ?? "bot-siege",
      nickname: p1?.nickname ?? "SiegeBot",
      isBot: !p1,
      connected: Boolean(p1),
      inventory: inv1,
      decoInventory: deco1,
      finishedBuild: false,
      nextFireAt: 0,
      lastShotAt: 0,
    };

    const sim = createSiegeWorld();
    return {
      settings,
      phase: "BUILD",
      phaseEndsAt: now + settings.buildDurationSec * 1000,
      activeTurnIdx: 0,
      turnEndsAt: now,
      seats: [seat0, seat1],
      sim,
      lastTickAt: now,
      accMs: 0,
      recentEvents: [],
      botBuildStep: 0,
      nextBotActionAt: now + 600,
    };
  },

  handleEvent(state, playerId, eventType, payload, now) {
    const idx = getSeatIndex(state, playerId);
    if (idx === -1 || state.phase === "GAMEOVER") {
      return { state, changed: false, error: "Invalid player or game over" };
    }
    const seat = state.seats[idx]!;
    const data = (payload ?? {}) as Record<string, unknown>;

    if (state.phase === "BUILD") {
      if (eventType === "place_block") {
        if (seat.finishedBuild) return { state, changed: false, error: "Already finished building" };
        const mat = String(data.material) as BlockMaterial;
        if (!MATERIALS[mat] || seat.inventory[mat] <= 0) {
          return { state, changed: false, error: "Out of blocks" };
        }
        const x = Number(data.x);
        const y = Number(data.y);
        const rotated = Boolean(data.rotated);
        if (!Number.isFinite(x) || !Number.isFinite(y)) return { state, changed: false };
        const placed = addBlock(state.sim, idx, mat, x, y, rotated);
        if (!placed) return { state, changed: false, error: "Cannot place there" };
        seat.inventory[mat] -= 1;
        return { state, changed: true };
      }

      if (eventType === "place_deco") {
        if (seat.finishedBuild) return { state, changed: false };
        const deco = String(data.deco) as DecoType;
        if (!DECO_ITEMS[deco] || seat.decoInventory[deco] <= 0) {
          return { state, changed: false, error: "Out of decorative items" };
        }
        const x = Number(data.x);
        const y = Number(data.y);
        if (!Number.isFinite(x) || !Number.isFinite(y)) return { state, changed: false };
        const placed = addDeco(state.sim, idx, deco, x, y);
        if (!placed) return { state, changed: false };
        seat.decoInventory[deco] -= 1;
        return { state, changed: true };
      }

      if (eventType === "remove_at") {
        if (seat.finishedBuild) return { state, changed: false };
        const x = Number(data.x);
        const y = Number(data.y);
        if (!Number.isFinite(x) || !Number.isFinite(y)) return { state, changed: false };
        const removed = removeAtPoint(state.sim, idx, x, y);
        if (!removed) return { state, changed: false };
        if (removed in seat.inventory) {
          seat.inventory[removed as BlockMaterial] += 1;
        } else if (removed in seat.decoInventory) {
          seat.decoInventory[removed as DecoType] += 1;
        }
        return { state, changed: true };
      }

      if (eventType === "finish_build") {
        seat.finishedBuild = true;
        if (state.seats[0].finishedBuild && state.seats[1].finishedBuild) {
          enterCombatPhase(state, now);
        }
        return { state, changed: true };
      }
      return { state, changed: false };
    }

    if (state.phase === "COMBAT" && eventType === "fire_weapon") {
      if (state.settings.turnMode === "alternating" && state.activeTurnIdx !== idx) {
        return { state, changed: false, error: "Wait for your turn" };
      }
      if (now < seat.nextFireAt) {
        return { state, changed: false, error: "Weapon recharging" };
      }
      const weapon = String(data.weapon) as WeaponId;
      const cfg = WEAPONS[weapon];
      if (!cfg) return { state, changed: false, error: "Unknown weapon" };
      const angle = Number(data.angle);
      const power = Number(data.power);
      if (!Number.isFinite(angle) || !Number.isFinite(power)) {
        return { state, changed: false, error: "Invalid aim" };
      }

      spawnWeaponShot(state.sim, idx, weapon, angle, power, now);
      seat.lastShotAt = now;
      seat.nextFireAt = now + cfg.cooldownMs;

      if (state.settings.turnMode === "alternating") {
        state.activeTurnIdx = idx === 0 ? 1 : 0;
        state.turnEndsAt = now + 15000;
      }
      return { state, changed: true };
    }

    return { state, changed: false };
  },

  onTick(state, now) {
    if (state.phase === "GAMEOVER") {
      state.lastTickAt = now;
      return { state, changed: false };
    }

    let changed = false;

    if (state.phase === "BUILD") {
      const botSeat = state.seats[1];
      if (botSeat.isBot && !botSeat.finishedBuild && now >= state.nextBotActionAt) {
        const hasMore = buildPresetBotFort(state.sim, botSeat, state.botBuildStep);
        state.botBuildStep += 1;
        if (!hasMore) {
          botSeat.finishedBuild = true;
          if (state.seats[0].finishedBuild) {
            enterCombatPhase(state, now);
          }
        } else {
          state.nextBotActionAt = now + 380;
        }
        changed = true;
      }

      if (state.phase === "BUILD" && now >= state.phaseEndsAt) {
        enterCombatPhase(state, now);
        changed = true;
      }
      state.lastTickAt = now;
      return { state, changed };
    }

    // COMBAT PHASE
    const dtMs = Math.min(50, Math.max(0, now - state.lastTickAt));
    state.lastTickAt = now;
    state.accMs += dtMs;
    const STEP_MS = 1000 / 60;
    while (state.accMs >= STEP_MS) {
      state.accMs -= STEP_MS;
      stepSiegePhysics(state.sim, STEP_MS, now);
      changed = true;
    }

    if (state.sim.pendingEvents.length > 0) {
      state.recentEvents = [...state.recentEvents, ...state.sim.pendingEvents].slice(-18);
      state.sim.pendingEvents.length = 0;
      changed = true;
    }

    // Alternating turn timeout
    if (state.settings.turnMode === "alternating" && now >= state.turnEndsAt) {
      state.activeTurnIdx = state.activeTurnIdx === 0 ? 1 : 0;
      state.turnEndsAt = now + 15000;
      changed = true;
    }

    // Bot AI firing
    for (const idx of [0, 1] as const) {
      const seat = state.seats[idx]!;
      if (!seat.isBot) continue;
      const canAct = state.settings.turnMode === "simultaneous" || state.activeTurnIdx === idx;
      if (canAct && now >= seat.nextFireAt && now >= state.nextBotActionAt) {
        const weapons: WeaponId[] = ["basic", "heavy", "triple", "blaster", "bouncer", "disruptor"];
        const weapon = weapons[Math.floor(Math.random() * weapons.length)]!;
        const cfg = WEAPONS[weapon];
        const aimAngle = idx === 1 ? -Math.PI + 0.35 + (Math.random() - 0.5) * 0.25 : -0.35 + (Math.random() - 0.5) * 0.25;
        const power = 0.72 + Math.random() * 0.24;
        spawnWeaponShot(state.sim, idx, weapon, aimAngle, power, now);
        seat.lastShotAt = now;
        seat.nextFireAt = now + cfg.cooldownMs + 900;
        state.nextBotActionAt = now + 2000;
        if (state.settings.turnMode === "alternating") {
          state.activeTurnIdx = idx === 0 ? 1 : 0;
          state.turnEndsAt = now + 15000;
        }
        changed = true;
      }
    }

    // Win check
    if (state.sim.charHp[0] <= 0 || state.sim.charHp[1] <= 0 || now >= state.phaseEndsAt) {
      state.phase = "GAMEOVER";
      return { state, changed: true, finished: buildResults(state) };
    }

    return { state, changed };
  },

  onPlayerDisconnect(state, playerId) {
    const idx = getSeatIndex(state, playerId);
    if (idx === -1) return { state, changed: false };
    state.seats[idx]!.connected = false;
    state.seats[idx]!.isBot = true;
    return { state, changed: true };
  },

  onPlayerReconnect(state, playerId) {
    const idx = getSeatIndex(state, playerId);
    if (idx === -1) return { state, changed: false };
    state.seats[idx]!.connected = true;
    state.seats[idx]!.isBot = false;
    return { state, changed: true };
  },

  viewFor(state) {
    const now = Date.now();
    const blocks = Array.from(state.sim.blocks.values()).map((b) => ({
      id: b.id,
      o: b.ownerIdx,
      m: b.material,
      x: Math.round(b.body.position.x),
      y: Math.round(b.body.position.y),
      a: Math.round(b.body.angle * 100) / 100,
      w: b.w,
      h: b.h,
      hp: Math.max(0, Math.round(b.hp)),
      maxHp: b.maxHp,
      dis: now < b.disruptedUntil,
    }));
    const decos = Array.from(state.sim.decos.values()).map((d) => ({
      id: d.id,
      o: d.ownerIdx,
      d: d.deco,
      x: Math.round(d.body.position.x),
      y: Math.round(d.body.position.y),
      a: Math.round(d.body.angle * 100) / 100,
      w: d.w,
      h: d.h,
    }));
    const projectiles = Array.from(state.sim.projectiles.values()).map((p) => ({
      id: p.id,
      o: p.ownerIdx,
      w: p.weapon,
      x: Math.round(p.body.position.x),
      y: Math.round(p.body.position.y),
      vx: Math.round(p.body.velocity.x * 10) / 10,
      vy: Math.round(p.body.velocity.y * 10) / 10,
    }));
    return {
      phase: state.phase,
      phaseTimeLeftMs: Math.max(0, state.phaseEndsAt - now),
      turnMode: state.settings.turnMode,
      activeTurnIdx: state.activeTurnIdx,
      turnTimeLeftMs: Math.max(0, state.turnEndsAt - now),
      seats: state.seats.map((s, i) => ({
        playerId: s.playerId,
        nickname: s.nickname,
        isBot: s.isBot,
        connected: s.connected,
        hp: state.sim.charHp[i]!,
        maxHp: WORLD.charMaxHp,
        inventory: s.inventory,
        decoInventory: s.decoInventory,
        finishedBuild: s.finishedBuild,
        cooldownMs: Math.max(0, s.nextFireAt - now),
        blockCount: blocks.filter((b) => b.o === i).length,
      })),
      blocks,
      decos,
      projectiles,
      events: state.recentEvents.filter((e) => now - e.at < 1000),
    };
  },
};
