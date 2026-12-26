import { describe, expect, it } from "vitest";
import type { RoomPlayer } from "@ctp/shared";
import { carromServerModule } from "./index.js";

function makePlayers(count: number): RoomPlayer[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `p${i + 1}`,
    nickname: `Player ${i + 1}`,
    initials: `P${i + 1}`,
    avatarId: "fox",
    isHost: i === 0,
    connected: true,
    ready: false,
    spectator: false,
    joinedAt: 1000 + i * 100,
    disconnectedAt: null,
  }));
}

describe("Carrom 5 game modes", () => {
  it("supports classic_1v1 with assigned Black/White coins", () => {
    const state = carromServerModule.initGame(
      makePlayers(2),
      { ...carromServerModule.defaultSettings, gameMode: "classic_1v1", humanColor: "white" },
      1000
    );
    expect(state.seats).toHaveLength(2);
    expect(state.seats[0].coinColor).toBe("white");
    expect(state.seats[1].coinColor).toBe("black");
  });

  it("supports point_1v1 with 10/20/50 point scoring", () => {
    const state = carromServerModule.initGame(
      makePlayers(2),
      { ...carromServerModule.defaultSettings, gameMode: "point_1v1" },
      1000
    );
    expect(state.seats).toHaveLength(2);
    expect(state.seats.every((s) => s.coinColor === "any")).toBe(true);
    const view = carromServerModule.viewFor(state, "p1") as { isPointMode: boolean };
    expect(view.isPointMode).toBe(true);
  });

  it("supports team_2v2 with opposite teammates (0&2 Team A, 1&3 Team B)", () => {
    const state = carromServerModule.initGame(
      makePlayers(4),
      { ...carromServerModule.defaultSettings, gameMode: "team_2v2", humanColor: "white" },
      1000
    );
    expect(state.seats).toHaveLength(4);
    expect(state.seats[0].teamId).toBe("A");
    expect(state.seats[2].teamId).toBe("A");
    expect(state.seats[1].teamId).toBe("B");
    expect(state.seats[3].teamId).toBe("B");
    expect(state.seats[0].side).toBe("bottom");
    expect(state.seats[2].side).toBe("top");
  });

  it("supports ffa_4p with 4 independent players and fills bots if <4 humans", () => {
    const state = carromServerModule.initGame(
      makePlayers(2),
      { ...carromServerModule.defaultSettings, gameMode: "ffa_4p" },
      1000
    );
    expect(state.seats).toHaveLength(4);
    expect(state.seats.every((s) => s.teamId === null && s.coinColor === "any")).toBe(true);
    expect(state.seats.filter((s) => s.isBot)).toHaveLength(2);
  });

  it("supports freestyle in both 1v1 and 2v2 formats with no assigned sides", () => {
    const s1 = carromServerModule.initGame(
      makePlayers(2),
      { ...carromServerModule.defaultSettings, gameMode: "freestyle", playerFormat: "1v1" },
      1000
    );
    expect(s1.seats).toHaveLength(2);
    expect(s1.seats.every((s) => s.coinColor === "any" && s.teamId === null)).toBe(true);

    const s2 = carromServerModule.initGame(
      makePlayers(4),
      { ...carromServerModule.defaultSettings, gameMode: "freestyle", playerFormat: "2v2" },
      1000
    );
    expect(s2.seats).toHaveLength(4);
    expect(s2.seats.every((s) => s.coinColor === "any")).toBe(true);
    expect(s2.seats[0].teamId).toBe("A");
    expect(s2.seats[1].teamId).toBe("B");
  });
});
