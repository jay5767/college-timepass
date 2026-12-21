import { describe, expect, it } from "vitest";
import type { RoomPlayer } from "@ctp/shared";
import { isValidPair, loadHLDatasets, loadHLManifest } from "./datasets.js";
import { higherLowerServerModule } from "./index.js";

function makePlayers(count = 2): RoomPlayer[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `p${i + 1}`,
    nickname: `Player${i + 1}`,
    initials: `P${i + 1}`,
    avatarId: "cat",
    isHost: i === 0,
    connected: true,
    disconnectedAt: null,
    ready: true,
    spectator: false,
    joinedAt: 1000 + i * 100,
  }));
}

describe("Higher or Lower", () => {
  it("loads all 12 datasets with >= 60 items each and enforces 3% gap in normal pairing", () => {
    const manifest = loadHLManifest();
    const datasets = loadHLDatasets();
    expect(manifest.length).toBeGreaterThanOrEqual(12);
    for (const entry of manifest) {
      const ds = datasets.get(entry.id);
      expect(ds).toBeDefined();
      expect(ds!.items.length).toBeGreaterThanOrEqual(60);
    }

    const base = { id: "a", name: "A", value: 100, unit: "u", year: "2024", source: "s" };
    const close = { id: "b", name: "B", value: 101, unit: "u", year: "2024", source: "s" };
    const clear = { id: "c", name: "C", value: 110, unit: "u", year: "2024", source: "s" };

    expect(isValidPair(base, close, "normal")).toBe(false);
    expect(isValidPair(base, close, "hard")).toBe(true);
    expect(isValidPair(base, clear, "normal")).toBe(true);
    expect(isValidPair(base, { ...base, id: "dup" }, "hard")).toBe(false);
  });

  it("never leaks itemB value in viewFor during GUESS and resolves survival elimination", () => {
    const now = 100_000;
    let state = higherLowerServerModule.initGame(
      makePlayers(2),
      {
        mode: "survival",
        sets: ["mountain_height"],
        timerSec: 10,
        questionCount: 10,
        difficulty: "normal",
      },
      now
    );

    const viewGuess = higherLowerServerModule.viewFor(state, "p2") as {
      phase: string;
      itemB: { value: number | null };
      reveal: unknown;
    };
    expect(viewGuess.phase).toBe("GUESS");
    expect(viewGuess.itemB.value).toBeNull();
    expect(viewGuess.reveal).toBeNull();

    const oldB = state.itemB;
    const correctChoice = oldB.value > state.itemA.value ? "higher" : "lower";
    const wrongChoice = correctChoice === "higher" ? "lower" : "higher";

    // P1 picks right, P2 picks wrong -> Survival should mark P2 eliminated & willEndGame
    state = higherLowerServerModule.handleEvent(
      state,
      "p1",
      "submit_guess",
      { choice: correctChoice, lock: true },
      now + 1000
    ).state;
    const lockRes = higherLowerServerModule.handleEvent(
      state,
      "p2",
      "submit_guess",
      { choice: wrongChoice, lock: true },
      now + 1200
    );
    state = lockRes.state;
    expect(state.phase).toBe("REVEAL");
    expect(state.players.p1!.eliminated).toBe(false);
    expect(state.players.p2!.eliminated).toBe(true);
    expect(state.willEndGame).toBe(true);

    const viewReveal = higherLowerServerModule.viewFor(state, "p2") as {
      itemB: { value: number | null };
    };
    expect(viewReveal.itemB.value).toBe(oldB.value);

    const finishRes = higherLowerServerModule.handleEvent(
      state,
      "p1",
      "next_step",
      {},
      now + 3000
    );
    expect(finishRes.finished).toBeDefined();
    expect(finishRes.finished!.rankings[0]!.playerId).toBe("p1");
    expect(finishRes.finished!.awards.some((a) => a.title === "Streak Master")).toBe(true);
  });

  it("applies Score Attack streak multipliers (1x -> 1.5x -> 2x) and picks fresh pairs across categories", () => {
    const now = 200_000;
    let state = higherLowerServerModule.initGame(
      makePlayers(1),
      {
        mode: "score_attack",
        sets: ["india_ipl", "mountain_height", "country_pop"],
        timerSec: 10,
        questionCount: 5,
        difficulty: "normal",
      },
      now
    );

    const stepPoints: number[] = [];
    const seenSets = new Set<string>([state.activeSetId]);
    for (let step = 1; step <= 5; step++) {
      const prevSet = state.activeSetId;
      const prevB = state.itemB;
      const right = state.itemB.value > state.itemA.value ? "higher" : "lower";
      // Submit near end of timer so speed bonus is 0 and multiplier progression is crystal clear
      const res = higherLowerServerModule.handleEvent(
        state,
        "p1",
        "submit_guess",
        { choice: right, lock: true },
        now + step * 20_000 + 9950
      );
      state = res.state;
      expect(state.phase).toBe("REVEAL");
      stepPoints.push(state.reveal!.playerOutcomes.p1!.pointsGained);

      const nextRes = higherLowerServerModule.handleEvent(
        state,
        "p1",
        "next_step",
        {},
        now + step * 20_000 + 11_000
      );
      if (step < 5) {
        state = nextRes.state;
        expect(state.itemA.id).not.toBe(prevB.id);
        expect(state.activeSetId).not.toBe(prevSet);
        seenSets.add(state.activeSetId);
      } else {
        expect(nextRes.finished).toBeDefined();
        expect(nextRes.finished!.rankings[0]!.score).toBe(
          stepPoints.reduce((a, b) => a + b, 0)
        );
      }
    }

    expect(seenSets.size).toBeGreaterThanOrEqual(2);
    // Streaks 1..2 -> 100x1, Streaks 3..4 -> 100x1.5 = 150, Streak 5 -> 100x2 = 200
    expect(stepPoints[0]).toBeGreaterThanOrEqual(100);
    expect(stepPoints[2]).toBeGreaterThanOrEqual(150);
    expect(stepPoints[4]).toBeGreaterThanOrEqual(200);
  });
});
