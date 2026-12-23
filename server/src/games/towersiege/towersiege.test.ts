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
  it("handles grid-snapped build placement, removal, and early combat transition", () => {
    const now = 1000;
    let state = towerSiegeServerModule.initGame(makePlayers(), DEFAULT_TOWER_SIEGE_SETTINGS, now);
    expect(state.phase).toBe("BUILD");

    // Reject placing outside build zone
    const bad = towerSiegeServerModule.handleEvent(state, "p1", "place_block", { material: "wood", x: 1200, y: 640, rotated: false }, now);
    expect(bad.changed).toBe(false);

    // Place wood block in P1 zone
    const ok = towerSiegeServerModule.handleEvent(state, "p1", "place_block", { material: "wood", x: 320, y: 640, rotated: false }, now);
    expect(ok.changed).toBe(true);
    state = ok.state;
    expect(state.sim.blocks.size).toBe(1);
    expect(state.seats[0].inventory.wood).toBe(9);

    // Remove it and refund inventory
    const rem = towerSiegeServerModule.handleEvent(state, "p1", "remove_at", { x: 320, y: 640 }, now);
    expect(rem.changed).toBe(true);
    state = rem.state;
    expect(state.sim.blocks.size).toBe(0);
    expect(state.seats[0].inventory.wood).toBe(10);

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
      const ticked = towerSiegeServerModule.onTick!(state, now + 40);
      state = ticked.state;
    }

    // Force KO on P2
    state.sim.charHp[1] = 0;
    const endTick = towerSiegeServerModule.onTick!(state, now + 80);
    expect(endTick.state.phase).toBe("GAMEOVER");
    expect(endTick.finished?.rankings[0]?.playerId).toBe("p1");
    expect(WORLD.charMaxHp).toBe(100);
  });
});
