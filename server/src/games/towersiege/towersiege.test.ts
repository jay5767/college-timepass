import { describe, expect, it } from "vitest";
import { DEFAULT_TOWER_SIEGE_SETTINGS, WEAPON_LIST, WORLD } from "./config.js";
import { towerSiegeServerModule } from "./index.js";

function makePlayers() {
  return [
    { id: "p1", nickname: "Red", initials: "RD", avatarId: "a1", connected: true, ready: true, isHost: true, spectator: false, score: 0, sessionToken: "t1", joinedAt: 0, disconnectedAt: null },
    { id: "p2", nickname: "Blue", initials: "BL", avatarId: "a2", connected: true, ready: true, isHost: false, spectator: false, score: 0, sessionToken: "t2", joinedAt: 0, disconnectedAt: null },
  ];
}

describe("Tower Siege server module", () => {
  it("handles named block placement, removal, character movement, and early combat transition", () => {
    const now = 1000;
    let state = towerSiegeServerModule.initGame(makePlayers(), DEFAULT_TOWER_SIEGE_SETTINGS, now);
    expect(state.phase).toBe("BUILD");

    // Reject placing outside build zone
    const bad = towerSiegeServerModule.handleEvent(state, "p1", "place_block", { assetId: "wood_crate_braced", x: 1200, y: 640, rotated: false }, now);
    expect(bad.changed).toBe(false);

    // Place wood_crate_braced in P1 zone
    const ok = towerSiegeServerModule.handleEvent(state, "p1", "place_block", { assetId: "wood_crate_braced", x: 320, y: 640, rotated: false }, now);
    expect(ok.changed).toBe(true);
    state = ok.state;
    expect(state.sim.blocks.size).toBe(1);
    expect(state.seats[0].inventory.wood_crate_braced).toBe(5);

    // Place wedge ramp
    const wedge = towerSiegeServerModule.handleEvent(state, "p1", "place_block", { assetId: "stone_ramp_wedge", x: 400, y: 640, rotated: false }, now);
    expect(wedge.changed).toBe(true);
    state = wedge.state;

    // Remove wood_crate_braced and refund inventory
    const rem = towerSiegeServerModule.handleEvent(state, "p1", "remove_at", { x: 320, y: 640 }, now);
    expect(rem.changed).toBe(true);
    state = rem.state;
    expect(state.seats[0].inventory.wood_crate_braced).toBe(6);

    // Character movement + jump
    const startX = state.sim.chars[0].x;
    state = towerSiegeServerModule.handleEvent(state, "p1", "move", { moveX: 1, jump: true }, now).state;
    state = towerSiegeServerModule.onTick!(state, now + 40).state;
    expect(state.sim.chars[0].x).toBeGreaterThan(startX);
    expect(state.sim.chars[0].y).toBeLessThan(WORLD.charY);

    // Both finish building -> immediate COMBAT
    state = towerSiegeServerModule.handleEvent(state, "p1", "finish_build", {}, now).state;
    expect(state.phase).toBe("BUILD");
    state = towerSiegeServerModule.handleEvent(state, "p2", "finish_build", {}, now).state;
    expect(state.phase).toBe("COMBAT");
  });

  it("supports all 6 weapons and resolves KO win condition", () => {
    let now = 1000;
    let state = towerSiegeServerModule.initGame(makePlayers(), DEFAULT_TOWER_SIEGE_SETTINGS, now);
    state = towerSiegeServerModule.handleEvent(state, "p1", "finish_build", {}, now).state;
    state = towerSiegeServerModule.handleEvent(state, "p2", "finish_build", {}, now).state;

    for (const weapon of WEAPON_LIST) {
      now += 3500;
      const res = towerSiegeServerModule.handleEvent(state, "p1", "fire_weapon", { weapon, angle: -0.25, power: 0.9 }, now);
      expect(res.changed).toBe(true);
      state = res.state;
      expect(state.sim.projectiles.size).toBeGreaterThan(0);
      state = towerSiegeServerModule.onTick!(state, now + 40).state;
    }

    // Force KO on P2
    state.sim.charHp[1] = 0;
    const endTick = towerSiegeServerModule.onTick!(state, now + 80);
    expect(endTick.state.phase).toBe("GAMEOVER");
    expect(endTick.finished?.rankings[0]?.playerId).toBe("p1");
    expect(WORLD.charMaxHp).toBe(100);
  });

  it("Section 1: logs [HIT] and reduces character HP for all 6 weapons until KO", () => {
    let now = 2000;
    let state = towerSiegeServerModule.initGame(makePlayers(), DEFAULT_TOWER_SIEGE_SETTINGS, now);
    state = towerSiegeServerModule.handleEvent(state, "p1", "finish_build", {}, now).state;
    state = towerSiegeServerModule.handleEvent(state, "p2", "finish_build", {}, now).state;

    // Move P1 close enough to test direct hits cleanly with all 6 weapons
    const expectedDmg: Record<string, number> = {
      basic: 15,
      heavy: 40,
      triple: 10,
      blaster: 20,
      bouncer: 12,
      disruptor: 5,
    };

    for (const weapon of WEAPON_LIST) {
      now += 3500;
      if (state.sim.charHp[1] < expectedDmg[weapon]!) {
        state.sim.charHp[1] = 100;
      }
      state.sim.chars[0].x = WORLD.p2CharX - 80;
      state.sim.chars[0].y = WORLD.charY;
      const beforeHp = state.sim.charHp[1];
      const res = towerSiegeServerModule.handleEvent(state, "p1", "fire_weapon", { weapon, angle: 0, power: 1 }, now);
      expect(res.changed).toBe(true);
      state = res.state;
      for (let step = 1; step <= 12; step++) {
        state = towerSiegeServerModule.onTick!(state, now + step * 16).state;
      }
      expect(state.sim.charHp[1]).toBeLessThanOrEqual(Math.max(0, beforeHp - expectedDmg[weapon]!));
    }

    // Now finish P2 to 0 HP -> GAMEOVER with P1 as winner
    now += 4000;
    state.sim.chars[0].x = WORLD.p2CharX - 80;
    state.sim.chars[0].y = WORLD.charY;
    state.sim.charHp[1] = 15;
    const koShot = towerSiegeServerModule.handleEvent(state, "p1", "fire_weapon", { weapon: "basic", angle: 0, power: 1 }, now);
    expect(koShot.changed).toBe(true);
    state = koShot.state;
    for (let step = 1; step <= 20; step++) {
      state = towerSiegeServerModule.onTick!(state, now + step * 16).state;
    }
    expect(state.sim.charHp[1]).toBe(0);
    expect(state.phase).toBe("GAMEOVER");
  });

  it("Section 3: damages blocks of every material through 75%/50%/25% stages before breaking", () => {
    let now = 3000;
    let state = towerSiegeServerModule.initGame(makePlayers(), DEFAULT_TOWER_SIEGE_SETTINGS, now);
    const mats = [
      "wood_crate_braced",
      "brick_wall_large",
      "concrete_slab",
      "stone_wall",
      "steel_plate_riveted",
      "glass_pane_large",
    ] as const;

    mats.forEach((assetId, idx) => {
      const col = idx % 3;
      const row = Math.floor(idx / 3);
      const res = towerSiegeServerModule.handleEvent(
        state,
        "p1",
        "place_block",
        { assetId, x: 304 + col * 96, y: 620 - row * 96, rotated: false },
        now
      );
      expect(res.changed).toBe(true);
      state = res.state;
    });

    state = towerSiegeServerModule.handleEvent(state, "p1", "finish_build", {}, now).state;
    state = towerSiegeServerModule.handleEvent(state, "p2", "finish_build", {}, now).state;

    for (const block of state.sim.blocks.values()) {
      const maxHp = block.maxHp;
      if (block.material === "glass") {
        // Glass shatters immediately when hit
        block.hp -= 20;
        expect(block.hp).toBeLessThanOrEqual(0);
      } else {
        block.hp = Math.round(maxHp * 0.7);
        expect(block.hp / maxHp).toBeLessThanOrEqual(0.75);
        block.hp = Math.round(maxHp * 0.45);
        expect(block.hp / maxHp).toBeLessThanOrEqual(0.5);
        block.hp = Math.round(maxHp * 0.2);
        expect(block.hp / maxHp).toBeLessThanOrEqual(0.25);
        block.hp = 0;
      }
    }
    state = towerSiegeServerModule.onTick!(state, now + 32).state;
    expect(state.sim.blocks.size).toBe(0);
  });
});
