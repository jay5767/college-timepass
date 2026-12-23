import type { GameMeta, GameRankingEntry, GameResultSummary } from "@ctp/shared";
import type { z } from "zod";
import type { ServerGameModule } from "../../core/GameRegistry.js";
import {
  BLOCK_ASSETS,
  DEFAULT_TOWER_SIEGE_SETTINGS,
  DECO_ITEMS,
  WEAPONS,
  WORLD,
  buildInventory,
  towerSiegeSettingsSchema,
  type BlockAssetId,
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
  stepCharacterMovement,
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
      "Move with A/D (or Arrows) & W/Space to jump; Left-click/tap to snap blocks onto your grid, Right-click to remove, R to rotate.",
      "Click Finished Building when ready (if both players finish early, Combat begins immediately).",
      "Combat Phase: Pick from 6 weapons (keys 1-6), aim from your character, and fire! Knock out the enemy character or have higher HP when time expires.",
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
  inventory: Record<BlockAssetId, number>;
  decoInventory: Record<DecoType, number>;
  finishedBuild: boolean;
  nextFireAt: number;
  lastShotAt: number;
  moveX: number;
  jumpRequested: boolean;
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
  const plan: Array<{ assetId: BlockAssetId; x: number; y: number; rot: boolean }> = [
    { assetId: "steel_base_plate", x: cx - 96, y: g - 12, rot: false },
    { assetId: "stone_wall", x: cx - 96, y: g - 48, rot: false },
    { assetId: "brick_wall_large", x: cx - 96, y: g - 96, rot: false },
    { assetId: "concrete_slab", x: cx - 96, y: g - 136, rot: false },
    { assetId: "stone_ramp_wedge", x: cx - 152, y: g - 24, rot: false },
    { assetId: "wood_frame_post", x: cx - 48, y: g - 40, rot: false },
    { assetId: "wood_beam_long", x: cx - 48, y: g - 96, rot: false },
    { assetId: "steel_plate_riveted", x: cx - 96, y: g - 176, rot: false },
    { assetId: "concrete_cinder_block", x: cx + 64, y: g - 16, rot: false },
    { assetId: "glass_pane_large", x: cx - 96, y: g - 232, rot: false },
  ];
  if (step >= plan.length) return false;
  const item = plan[step]!;
  if (seat.inventory[item.assetId] > 0) {
    const placed = addBlock(sim, 1, item.assetId, item.x, item.y, item.rot);
    if (placed) seat.inventory[item.assetId] -= 1;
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
      moveX: 0,
      jumpRequested: false,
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
      moveX: 0,
      jumpRequested: false,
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

    if (eventType === "move") {
      const canMove =
        state.settings.movementMode === "both" ||
        (state.settings.movementMode === "build_only" && state.phase === "BUILD");
      if (!canMove) {
        seat.moveX = 0;
        seat.jumpRequested = false;
        return { state, changed: false };
      }
      const mx = Number(data.moveX);
      seat.moveX = Number.isFinite(mx) ? Math.max(-1, Math.min(1, mx)) : 0;
      if (data.jump) seat.jumpRequested = true;
      return { state, changed: false };
    }

    if (state.phase === "BUILD") {
      if (eventType === "place_block") {
        if (seat.finishedBuild) return { state, changed: false, error: "Already finished building" };
        const assetId = String(data.assetId) as BlockAssetId;
        if (!BLOCK_ASSETS[assetId] || seat.inventory[assetId] <= 0) {
          return { state, changed: false, error: "Out of blocks" };
        }
        const x = Number(data.x);
        const y = Number(data.y);
        const rotated = Boolean(data.rotated);
        if (!Number.isFinite(x) || !Number.isFinite(y)) return { state, changed: false };
        const placed = addBlock(state.sim, idx, assetId, x, y, rotated);
        if (!placed) return { state, changed: false, error: "Cannot place there" };
        seat.inventory[assetId] -= 1;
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
          seat.inventory[removed as BlockAssetId] += 1;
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
    const dtMs = Math.min(50, Math.max(0, now - state.lastTickAt));
    state.lastTickAt = now;

    // Step character movement if enabled in this phase
    const canMoveNow =
      state.settings.movementMode === "both" ||
      (state.settings.movementMode === "build_only" && state.phase === "BUILD");
    if (canMoveNow && dtMs > 0) {
      const prevX0 = state.sim.chars[0].x;
      const prevY0 = state.sim.chars[0].y;
      const prevX1 = state.sim.chars[1].x;
      const prevY1 = state.sim.chars[1].y;
      stepCharacterMovement(
        state.sim,
        [
          { moveX: state.seats[0].moveX, jump: state.seats[0].jumpRequested },
          { moveX: state.seats[1].moveX, jump: state.seats[1].jumpRequested },
        ],
        dtMs
      );
      state.seats[0].jumpRequested = false;
      state.seats[1].jumpRequested = false;
      if (
        Math.abs(state.sim.chars[0].x - prevX0) > 0.2 ||
        Math.abs(state.sim.chars[0].y - prevY0) > 0.2 ||
        Math.abs(state.sim.chars[1].x - prevX1) > 0.2 ||
        Math.abs(state.sim.chars[1].y - prevY1) > 0.2
      ) {
        changed = true;
      }
    }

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
          state.nextBotActionAt = now + 340;
        }
        changed = true;
      }

      if (state.phase === "BUILD" && now >= state.phaseEndsAt) {
        enterCombatPhase(state, now);
        changed = true;
      }
      return { state, changed };
    }

    // COMBAT PHASE: fixed 60 Hz Matter.js physics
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

    if (state.settings.turnMode === "alternating" && now >= state.turnEndsAt) {
      state.activeTurnIdx = state.activeTurnIdx === 0 ? 1 : 0;
      state.turnEndsAt = now + 15000;
      changed = true;
    }

    // Bot AI firing & occasional dodge movement
    for (const idx of [0, 1] as const) {
      const seat = state.seats[idx]!;
      if (!seat.isBot) continue;
      if (state.settings.movementMode === "both") {
        const ch = state.sim.chars[idx]!;
        const homeX = idx === 0 ? WORLD.p1CharX : WORLD.p2CharX;
        seat.moveX = Math.sin(now / 900 + idx) * 0.45 + (homeX - ch.x) * 0.005;
      }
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
    state.seats[idx]!.moveX = 0;
    return { state, changed: true };
  },

  viewFor(state) {
    const now = Date.now();
    const blocks = Array.from(state.sim.blocks.values()).map((b) => ({
      id: b.id,
      o: b.ownerIdx,
      aId: b.assetId,
      m: b.material,
      x: Math.round(b.body.position.x),
      y: Math.round(b.body.position.y),
      a: Math.round(b.body.angle * 100) / 100,
      w: b.w,
      h: b.h,
      rot: b.rotated,
      hp: Math.max(0, Math.round(b.hp)),
      maxHp: b.maxHp,
      dis: now < b.disruptedUntil,
    }));
    const decos = Array.from(state.sim.decos.values()).map((d) => ({
      id: d.id,
      o: d.ownerIdx,
      d: d.deco,
      x: d.x,
      y: d.y,
      w: d.w,
      h: d.h,
    }));
    const projectiles = Array.from(state.sim.projectiles.values()).map((p) => ({
      id: p.id,
      o: p.ownerIdx,
      w: p.weapon,
      x: Math.round(p.body.position.x),
      y: Math.round(p.body.position.y),
    }));
    return {
      phase: state.phase,
      phaseTimeLeftMs: Math.max(0, state.phaseEndsAt - now),
      turnMode: state.settings.turnMode,
      movementMode: state.settings.movementMode,
      activeTurnIdx: state.activeTurnIdx,
      seats: state.seats.map((s, i) => {
        const ch = state.sim.chars[i]!;
        return {
          playerId: s.playerId,
          nickname: s.nickname,
          isBot: s.isBot,
          connected: s.connected,
          hp: state.sim.charHp[i]!,
          maxHp: WORLD.charMaxHp,
          x: Math.round(ch.x),
          y: Math.round(ch.y),
          vx: Math.round(ch.vx),
          facing: ch.facing,
          hit: now - ch.hitAt < 240,
          inventory: s.inventory,
          decoInventory: s.decoInventory,
          finishedBuild: s.finishedBuild,
          cooldownMs: Math.max(0, s.nextFireAt - now),
          blockCount: blocks.filter((b) => b.o === i).length,
        };
      }),
      blocks,
      decos,
      projectiles,
      events: state.recentEvents.filter((e) => now - e.at < 1000),
    };
  },
};
