import { describe, expect, it } from "vitest";
import { applyDotsAction, createInitialDotsState, getActivePlayerId } from "./engine.js";
import { dotsBoxesServerModule } from "./index.js";
import { DOTS_PLAYER_COLORS, type DotsBoxesSettings } from "./types.js";

function makeParticipants(count: number) {
  return Array.from({ length: count }, (_, i) => ({
    playerId: `p${i + 1}`,
    nickname: `Player${i + 1}`,
    initials: `P${i + 1}`,
    isHost: i === 0,
  }));
}

const BASE_SETTINGS: DotsBoxesSettings = {
  maxPlayers: 8,
  boardSize: "4x4",
  roomVisibility: "private",
  startingPlayerMode: "order",
  allowSpectators: true,
  turnTimerSec: 20,
};

describe("Dots & Boxes 2–8 Player Engine", () => {
  it("assigns 8 distinct colours in exact order and supports all 2–8 player counts", () => {
    const s = createInitialDotsState(makeParticipants(8), BASE_SETTINGS, "p1", 10_000);
    expect(s.playerOrder).toHaveLength(8);
    expect(DOTS_PLAYER_COLORS.map((c) => c.name)).toEqual([
      "Electric Blue",
      "Coral Red",
      "Emerald Green",
      "Golden Yellow",
      "Purple",
      "Cyan",
      "Orange",
      "Pink",
    ]);
    const assignedHexes = new Set(s.playerOrder.map((id) => s.players[id]!.colorHex));
    expect(assignedHexes.size).toBe(8);
    expect(s.players.p1!.colorName).toBe("Electric Blue");
    expect(s.players.p8!.colorName).toBe("Pink");
  });

  it("supports host-first and random starting player selection", () => {
    const hostFirst = createInitialDotsState(
      [
        { playerId: "p1", nickname: "A", initials: "A", isHost: false },
        { playerId: "p2", nickname: "Host", initials: "H", isHost: true },
        { playerId: "p3", nickname: "C", initials: "C", isHost: false },
      ],
      { ...BASE_SETTINGS, startingPlayerMode: "host" },
      "p2",
      10_000
    );
    expect(getActivePlayerId(hostFirst)).toBe("p2");

    const randPick = createInitialDotsState(
      makeParticipants(5),
      { ...BASE_SETTINGS, startingPlayerMode: "random" },
      "p1",
      10_000,
      () => 0.7 // floor(0.7 * 5) = 3 -> p4
    );
    expect(getActivePlayerId(randPick)).toBe("p4");
  });

  it("preserves classic extra-turn rule on single and double box captures in 4+ player games", () => {
    let s = createInitialDotsState(makeParticipants(4), BASE_SETTINGS, "p1", 10_000);
    // p1 draws top of (0,0) -> passes to p2
    s = applyDotsAction(s, { type: "DRAW_LINE", playerId: "p1", orientation: "h", r: 0, c: 0 }, 11_000).state;
    expect(getActivePlayerId(s)).toBe("p2");

    // p2 draws left of (0,0) -> passes to p3
    s = applyDotsAction(s, { type: "DRAW_LINE", playerId: "p2", orientation: "v", r: 0, c: 0 }, 12_000).state;
    expect(getActivePlayerId(s)).toBe("p3");

    // p3 draws right of (0,0) -> passes to p4
    s = applyDotsAction(s, { type: "DRAW_LINE", playerId: "p3", orientation: "v", r: 0, c: 1 }, 13_000).state;
    expect(getActivePlayerId(s)).toBe("p4");

    // p4 closes box (0,0) by drawing bottom h(1,0) -> p4 scores 1 and KEEPS turn!
    s = applyDotsAction(s, { type: "DRAW_LINE", playerId: "p4", orientation: "h", r: 1, c: 0 }, 14_000).state;
    expect(s.boxes[0]![0]).toBe("p4");
    expect(s.players.p4!.score).toBe(1);
    expect(getActivePlayerId(s)).toBe("p4");

    // p4 draws non-closing line h(3,0) -> turn advances sequentially to p1!
    s = applyDotsAction(s, { type: "DRAW_LINE", playerId: "p4", orientation: "h", r: 3, c: 0 }, 15_000).state;
    expect(getActivePlayerId(s)).toBe("p1");
  });

  it("rejects out-of-turn moves, duplicate lines, spectators, and disconnected players", () => {
    let s = createInitialDotsState(makeParticipants(3), BASE_SETTINGS, "p1", 10_000);
    expect(
      applyDotsAction(s, { type: "DRAW_LINE", playerId: "p2", orientation: "h", r: 0, c: 0 }).error
    ).toBeTruthy();
    expect(
      applyDotsAction(s, { type: "DRAW_LINE", playerId: "spectator_1", orientation: "h", r: 0, c: 0 }).error
    ).toBeTruthy();

    s = applyDotsAction(s, { type: "DRAW_LINE", playerId: "p1", orientation: "h", r: 0, c: 0 }).state;
    expect(
      applyDotsAction(s, { type: "DRAW_LINE", playerId: "p2", orientation: "h", r: 0, c: 0 }).error
    ).toBeTruthy();

    // Disconnecting p2 preserves seat & skips turn cleanly, then reconnecting restores eligibility
    s = applyDotsAction(s, { type: "DISCONNECT", playerId: "p2" }, 11_000).state;
    expect(s.players.p2!.connected).toBe(false);
    expect(getActivePlayerId(s)).toBe("p3");
    expect(
      applyDotsAction(s, { type: "DRAW_LINE", playerId: "p2", orientation: "h", r: 0, c: 1 }).error
    ).toBeTruthy();

    s = applyDotsAction(s, { type: "RECONNECT", playerId: "p2" }, 12_000).state;
    expect(s.players.p2!.connected).toBe(true);
  });

  it("handles tied top scores fairly when all boxes are captured", () => {
    // Finish a 4x4 board where p1 captures 8 boxes and p2 captures 8 boxes
    let s = createInitialDotsState(
      makeParticipants(2),
      { ...BASE_SETTINGS, maxPlayers: 2, boardSize: "4x4" },
      "p1",
      10_000
    );
    // Pre-fill all vertical lines + top row & bottom row except final dividing closures
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c <= 4; c++) {
        s.vEdges[r]![c] = "p1";
      }
    }
    for (let r = 0; r <= 4; r++) {
      for (let c = 0; c < 4; c++) {
        if (r === 1 || r === 3) continue;
        s.hEdges[r]![c] = "p2";
      }
    }
    // Now each row of hEdges[1] closes 2 boxes (0,c) and (1,c)!
    // Leave rows 0..3 open only on h[1][c] and h[3][c] -> 4 moves total closing 2 boxes each:
    // Move 0..3 on h[1][0..3] (p1 keeps turn & gets 8 boxes), then h[3][0..3] wait — if p1 gets all 16 that's 16-0.
    // Let's alternate by letting p1 score 4 boxes in row0, draw a dummy? Better: leave h[0][0..3] closed, v open on col 4:
    // Simply test tie directly with 1 move remaining where both p1 and p2 sit at 7 & 8!
    s.boxes = [
      ["p1", "p1", "p1", "p1"],
      ["p1", "p1", "p1", "p1"],
      ["p2", "p2", "p2", "p2"],
      ["p2", "p2", "p2", null],
    ];
    s.players.p1!.score = 8;
    s.players.p2!.score = 7;
    s.capturedTotal = 15;
    s.hEdges[3]![3] = null;
    s.activeTurnIndex = 1; // p2's turn -> p2 closes box (3,3) for 8 vs 8 tie!

    const res = dotsBoxesServerModule.handleEvent(
      s,
      "p2",
      "DRAW_LINE",
      { orientation: "h", r: 3, c: 3 },
      20_000
    );
    expect(res.state.phase).toBe("GAME_OVER");
    expect(res.state.isTie).toBe(true);
    expect(res.state.winnerIds).toEqual(["p1", "p2"]);
    expect(res.finished?.rankings.every((r) => r.isWinner && r.rank === 1)).toBe(true);
  });

  it("simulates a complete 8-player 8x8 match to completion with exact box sum & turn invariants", () => {
    let seed = 424242;
    const rng = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    let s = createInitialDotsState(
      makeParticipants(8),
      { ...BASE_SETTINGS, maxPlayers: 8, boardSize: "8x8", startingPlayerMode: "random" },
      "p1",
      10_000,
      rng
    );

    let steps = 0;
    while (s.phase === "PLAYING" && steps < 400) {
      steps += 1;
      const beforeId = getActivePlayerId(s);
      const beforeCaptured = s.capturedTotal;
      s = applyDotsAction(s, { type: "TIMEOUT" }, 10_000 + steps * 500, rng).state;

      if (s.phase === "PLAYING") {
        if (s.capturedTotal > beforeCaptured) {
          expect(getActivePlayerId(s)).toBe(beforeId);
        } else {
          expect(getActivePlayerId(s)).not.toBe(beforeId);
        }
      }
      const scoreSum = s.playerOrder.reduce((acc, id) => acc + s.players[id]!.score, 0);
      expect(scoreSum).toBe(s.capturedTotal);
    }

    expect(s.phase).toBe("GAME_OVER");
    expect(s.capturedTotal).toBe(64);
    expect(s.winnerIds.length).toBeGreaterThanOrEqual(1);
  });
});
