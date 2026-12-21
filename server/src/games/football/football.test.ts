import { describe, expect, it } from "vitest";
import Matter from "matter-js";
import type { RoomPlayer } from "@ctp/shared";
import { DEFAULT_FOOTBALL_SETTINGS, footballServerModule } from "./index.js";
import type { FootballSettings } from "./types.js";

function makePlayers(count: number): RoomPlayer[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `p${i + 1}`,
    nickname: `Player ${i + 1}`,
    initials: `P${i + 1}`,
    avatar: "dragon",
    isHost: i === 0,
    connected: true,
    spectator: false,
    joinedAt: 1000 + i,
    disconnectedAt: null,
    ready: true,
  }));
}

describe("Football server game module", () => {
  it("initializes 2v2 with balanced teams and two nets", () => {
    const players = makePlayers(2);
    const settings: FootballSettings = {
      ...DEFAULT_FOOTBALL_SETTINGS,
      mode: "2v2",
      botCount: 2,
      matchLength: "goals_3",
    };

    const state = footballServerModule.initGame(players, settings, 1000);
    expect(state.participants).toHaveLength(4);
    expect(state.participants.filter((p) => p.team === "A")).toHaveLength(2);
    expect(state.participants.filter((p) => p.team === "B")).toHaveLength(2);
    expect(state.world.nets).toHaveLength(2);
    expect(state.goalTarget).toBe(3);
  });

  it("initializes 1v1v1v1 in both 4side and corner layouts", () => {
    const players = makePlayers(1);
    const sideState = footballServerModule.initGame(
      players,
      { ...DEFAULT_FOOTBALL_SETTINGS, mode: "ffa", ffaLayout: "4side", botCount: 3 },
      1000
    );
    expect(sideState.world.nets).toHaveLength(4);
    expect(sideState.world.nets.map((n) => n.side)).toEqual(["left", "right", "top", "bottom"]);

    const cornerState = footballServerModule.initGame(
      players,
      { ...DEFAULT_FOOTBALL_SETTINGS, mode: "ffa", ffaLayout: "corner", botCount: 3 },
      1000
    );
    expect(cornerState.world.nets).toHaveLength(4);
    expect(cornerState.world.nets.map((n) => n.side)).toEqual(["tl", "tr", "bl", "br"]);
  });

  it("prevents high-speed ball from tunneling through arena walls", () => {
    const players = makePlayers(2);
    const state = footballServerModule.initGame(
      players,
      { ...DEFAULT_FOOTBALL_SETTINGS, mode: "2v2", botCount: 0, fieldSize: "medium" },
      1000
    );

    // Launch ball toward top wall at extreme speed
    Matter.Body.setPosition(state.world.ball, {
      x: state.world.fieldWidth / 2,
      y: state.world.ballRadius + 10,
    });
    Matter.Body.setVelocity(state.world.ball, { x: 0, y: -45 });

    let now = 1000;
    for (let i = 0; i < 30; i++) {
      now += 17;
      footballServerModule.onTick?.(state, now);
    }

    const pos = state.world.ball.position;
    expect(pos.y).toBeGreaterThanOrEqual(0);
    expect(pos.y).toBeLessThanOrEqual(state.world.fieldHeight);
  });

  it("scores a goal in 2v2 and ends match when goalTarget is reached", () => {
    const players = makePlayers(2);
    const state = footballServerModule.initGame(
      players,
      {
        ...DEFAULT_FOOTBALL_SETTINGS,
        mode: "2v2",
        botCount: 0,
        matchLength: "goals_3",
      },
      1000
    );

    const netB = state.world.nets.find((n) => n.ownerId === "B")!;
    state.lastTouchPlayerId = "p1"; // Team A player
    let now = 1000;

    for (let g = 1; g <= 3; g++) {
      Matter.Body.setPosition(state.world.ball, {
        x: netB.x + netB.width / 2,
        y: netB.y + netB.height / 2,
      });
      now += 20;
      const res = footballServerModule.onTick!(state, now);
      if (g < 3) {
        expect(res.finished).toBeUndefined();
        expect(state.phase).toBe("GOAL_PAUSE");
        now += 1900;
        footballServerModule.onTick!(state, now);
        expect(state.phase).toBe("PLAY");
      } else {
        expect(res.finished).toBeDefined();
        expect(state.phase).toBe("GAME_OVER");
        expect(state.teamScores.A).toBe(3);
      }
    }
  });

  it("supports static and movable bots", () => {
    const players = makePlayers(1);
    const movableState = footballServerModule.initGame(
      players,
      {
        ...DEFAULT_FOOTBALL_SETTINGS,
        mode: "2v2",
        botCount: 3,
        botBehavior: "movable",
        botDifficulty: "hard",
      },
      1000
    );
    const bot = movableState.participants.find((p) => p.isBot)!;
    const botBody = movableState.world.playerBodies.get(bot.id)!;
    const startX = botBody.position.x;
    const startY = botBody.position.y;

    // Place ball right next to bot so it moves toward it
    Matter.Body.setPosition(movableState.world.ball, { x: startX + 35, y: startY });
    let now = 1000;
    for (let i = 0; i < 10; i++) {
      now += 20;
      footballServerModule.onTick!(movableState, now);
    }
    expect(Math.hypot(botBody.position.x - startX, botBody.position.y - startY)).toBeGreaterThan(1);
  });

  it("collects and triggers power-ups", () => {
    const players = makePlayers(2);
    const state = footballServerModule.initGame(
      players,
      { ...DEFAULT_FOOTBALL_SETTINGS, powerUpsEnabled: true, botCount: 0 },
      1000
    );
    const p1Body = state.world.playerBodies.get("p1")!;
    state.pickups.push({
      id: "pu-1",
      kind: "speed_boost",
      x: p1Body.position.x,
      y: p1Body.position.y,
      radius: 14,
      spawnedAt: 1000,
    });

    footballServerModule.onTick!(state, 1020);
    const p1 = state.participants.find((p) => p.id === "p1")!;
    expect(p1.heldPowerUp).toBe("speed_boost");

    footballServerModule.handleEvent(state, "p1", "input", { moveX: 1, moveY: 0, triggerPower: true }, 1040);
    expect(p1.heldPowerUp).toBeNull();
    expect(p1.activePowerUp).toBe("speed_boost");
  });

  it("turns disconnected player into bot and restores control on reconnect", () => {
    const players = makePlayers(2);
    const state = footballServerModule.initGame(players, DEFAULT_FOOTBALL_SETTINGS, 1000);

    footballServerModule.onPlayerDisconnect!(state, "p2", 1200);
    const p2Disc = state.participants.find((p) => p.id === "p2")!;
    expect(p2Disc.connected).toBe(false);
    expect(p2Disc.isBot).toBe(true);

    footballServerModule.onPlayerReconnect!(state, "p2", 1500);
    expect(p2Disc.connected).toBe(true);
    expect(p2Disc.isBot).toBe(false);
  });
});
