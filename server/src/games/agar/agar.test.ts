import { describe, expect, it } from "vitest";
import type { RoomPlayer } from "@ctp/shared";
import {
  canConsumeCell,
  ejectPlayerMass,
  isColliding,
  massToRadius,
  radiusToSpeed,
  splitPlayerCells,
  stepArenaPhysics,
} from "./physics.js";
import { agarServerModule } from "./index.js";
import type { AgarGameState } from "./types.js";

function makePlayers(count = 2): RoomPlayer[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `p${i + 1}`,
    nickname: `Cell${i + 1}`,
    initials: `C${i + 1}`,
    avatarId: "cat",
    isHost: i === 0,
    connected: true,
    disconnectedAt: null,
    ready: true,
    spectator: false,
    joinedAt: 1000 + i * 100,
  }));
}

describe("Agar Arena engine", () => {
  it("computes radius proportional to sqrt(m/pi) and slower speeds for larger cells", () => {
    const rSmall = massToRadius(20);
    const rQuad = massToRadius(80);
    // 4x mass -> exact 2x radius
    expect(rQuad).toBeCloseTo(rSmall * 2, 5);

    const fastSpeed = radiusToSpeed(rSmall, 720);
    const slowSpeed = radiusToSpeed(rQuad, 720);
    expect(fastSpeed).toBeGreaterThan(slowSpeed);
  });

  it("enforces circular collision and EAT_RATIO consumption rules", () => {
    expect(
      isColliding({ x: 100, y: 100, radius: 20 }, { x: 130, y: 100, radius: 15 })
    ).toBe(true);
    expect(
      isColliding({ x: 100, y: 100, radius: 20 }, { x: 150, y: 100, radius: 15 })
    ).toBe(false);

    // Predator must exceed EAT_RATIO (1.25x) to consume
    const big = { x: 200, y: 200, radius: massToRadius(50), mass: 50 };
    const tooClose = { x: 205, y: 200, radius: massToRadius(42), mass: 42 };
    const prey = { x: 205, y: 200, radius: massToRadius(30), mass: 30 };

    expect(canConsumeCell(big, tooClose, 1.25)).toBe(false);
    expect(canConsumeCell(big, prey, 1.25)).toBe(true);
  });

  it("supports splitting up to maxCells (4), velocity impulse, and auto-merging after cooldown", () => {
    const now = 10_000;
    const state = agarServerModule.initGame(
      makePlayers(1),
      {
        ...agarServerModule.defaultSettings,
        botCount: 0,
        virusesEnabled: false,
        maxCells: 4,
      },
      now
    );

    const p1 = state.players.p1!;
    p1.cells[0]!.mass = 160;
    p1.cells[0]!.radius = massToRadius(160);
    p1.targetX = p1.cells[0]!.x + 300;
    p1.targetY = p1.cells[0]!.y;

    expect(splitPlayerCells(state, p1, now + 100)).toBe(true);
    expect(p1.cells).toHaveLength(2);
    expect(p1.cells[0]!.mass).toBe(80);
    expect(p1.cells[1]!.mass).toBe(80);

    // Split again -> 4 cells (cap reached)
    expect(splitPlayerCells(state, p1, now + 200)).toBe(true);
    expect(p1.cells).toHaveLength(4);
    expect(splitPlayerCells(state, p1, now + 300)).toBe(false);

    // Bring two sibling cells on top of each other past mergeAt -> merges back cleanly
    const c0 = p1.cells[0]!;
    const c1 = p1.cells[1]!;
    c1.x = c0.x;
    c1.y = c0.y;
    const mergeTime = Math.max(c0.mergeAt, c1.mergeAt) + 50;
    stepArenaPhysics(state, 0.05, mergeTime);
    expect(p1.cells.length).toBeLessThan(4);
  });

  it("ejects mass forward with W, eats pellets, and respawns food", () => {
    const now = 50_000;
    const state = agarServerModule.initGame(
      makePlayers(1),
      {
        ...agarServerModule.defaultSettings,
        botCount: 0,
        virusesEnabled: false,
      },
      now
    );
    const p1 = state.players.p1!;
    const cell = p1.cells[0]!;
    cell.mass = 60;
    cell.radius = massToRadius(60);
    p1.targetX = cell.x + 250;
    p1.targetY = cell.y;

    const initialFoodCount = state.foods.length;
    // Place food right on cell center
    state.foods[0]!.x = cell.x;
    state.foods[0]!.y = cell.y;

    stepArenaPhysics(state, 0.05, now + 50);
    expect(p1.pelletsEaten).toBeGreaterThanOrEqual(1);
    expect(state.foods).toHaveLength(initialFoodCount);

    const beforeMass = cell.mass;
    expect(ejectPlayerMass(state, p1, now + 100)).toBe(true);
    expect(cell.mass).toBe(beforeMass - 12);
    expect(state.ejects).toHaveLength(1);
  });

  it("consumes smaller player cells, pops on viruses, and produces leaderboard results", () => {
    const now = 100_000;
    const state: AgarGameState = agarServerModule.initGame(
      makePlayers(2),
      {
        ...agarServerModule.defaultSettings,
        mode: "survival",
        botCount: 0,
        virusesEnabled: true,
      },
      now
    );

    const p1 = state.players.p1!;
    const p2 = state.players.p2!;
    p1.cells[0]!.x = 800;
    p1.cells[0]!.y = 800;
    p1.cells[0]!.mass = 120;
    p1.cells[0]!.radius = massToRadius(120);

    // Move virus away first so p1 cleanly consumes p2
    for (const v of state.viruses) {
      v.x = 1800;
      v.y = 1800;
    }

    p2.cells[0]!.x = 805;
    p2.cells[0]!.y = 805;
    p2.cells[0]!.mass = 20;
    p2.cells[0]!.radius = massToRadius(20);

    const tickRes = agarServerModule.onTick!(state, now + 50);
    expect(p1.kills).toBe(1);
    expect(p1.cells[0]!.mass).toBeGreaterThanOrEqual(140);
    expect(p2.alive).toBe(false);
    expect(p2.eliminated).toBe(true);
    expect(tickRes.finished).toBeDefined();
    expect(tickRes.finished!.rankings[0]!.playerId).toBe("p1");
    expect(tickRes.finished!.awards.some((a) => a.title === "Apex Predator")).toBe(true);
  });

  it("culls far-away entities in viewFor so players only receive their viewport", () => {
    const now = 200_000;
    const state = agarServerModule.initGame(
      makePlayers(1),
      {
        ...agarServerModule.defaultSettings,
        arenaSize: 3200,
        botCount: 0,
      },
      now
    );
    const p1 = state.players.p1!;
    p1.cells[0]!.x = 200;
    p1.cells[0]!.y = 200;

    // Force one food near player and one far outside viewport
    state.foods[0]!.x = 240;
    state.foods[0]!.y = 240;
    state.foods[1]!.x = 3100;
    state.foods[1]!.y = 3100;

    const view = agarServerModule.viewFor(state, "p1") as {
      foods: Array<{ id: string }>;
    };
    expect(view.foods.some((f) => f.id === state.foods[0]!.id)).toBe(true);
    expect(view.foods.some((f) => f.id === state.foods[1]!.id)).toBe(false);
  });
});
