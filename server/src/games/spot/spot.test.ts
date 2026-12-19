import { describe, expect, it } from "vitest";
import type { RoomPlayer } from "@ctp/shared";
import { MIN_TARGET_RADIUS_PX, generateSpotPuzzle } from "./generator.js";
import { spotServerModule } from "./index.js";
import type { SpotGameState } from "./types.js";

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

describe("Spot the Difference", () => {
  it("generates valid puzzles across Gallery (spot-the-difference.com), Curated, and Illustrated styles", () => {
    const curated = generateSpotPuzzle({ seed: 101, difficulty: "medium", pictureStyle: "curated" });
    const photoEasy = generateSpotPuzzle({ seed: 101, difficulty: "easy", pictureStyle: "photos" });
    const photoHard = generateSpotPuzzle({ seed: 202, difficulty: "hard", pictureStyle: "photos" });
    const illHard = generateSpotPuzzle({ seed: 303, difficulty: "hard", pictureStyle: "illustrated" });

    expect(curated.differences).toHaveLength(8);
    expect(curated.imageUrlA).toMatch(/^\/spot\/puzzles\//);
    expect(curated.imageUrlB).toMatch(/^\/spot\/puzzles\//);
    expect(photoEasy.differences.length).toBeGreaterThanOrEqual(4);
    expect(photoEasy.attribution).toContain("spot-the-difference.com");
    expect(photoEasy.imageUrlA).toMatch(/^\/spot\/gallery\//);
    expect(photoEasy.imageUrlB).toMatch(/^\/spot\/gallery\//);
    expect(photoHard.differences.length).toBeGreaterThanOrEqual(9);
    expect(illHard.differences).toHaveLength(10);

    for (const puzzle of [curated, photoEasy, photoHard, illHard]) {
      for (const diff of puzzle.differences) {
        expect(diff.hitboxes.length).toBeGreaterThanOrEqual(1);
        for (const box of diff.hitboxes) {
          expect(box.radius).toBeGreaterThanOrEqual(MIN_TARGET_RADIUS_PX);
        }
      }
    }
  });

  it("never leaks unfound secret differences in viewFor during PLAY", () => {
    const now = 100_000;
    const state = spotServerModule.initGame(
      makePlayers(2),
      {
        mode: "coop",
        difficulty: "easy",
        pictureStyle: "photos",
        rounds: 1,
        timePerRound: 90,
        hintCount: 2,
      },
      now
    );

    const view = spotServerModule.viewFor(state, "p2") as {
      allDifferences?: unknown;
      foundDifferences: unknown[];
      totalDifferences: number;
    };

    expect(view.totalDifferences).toBe(state.puzzle.differences.length);
    expect(view.foundDifferences).toHaveLength(0);
    expect(view.allDifferences).toBeUndefined();
    const serialized = JSON.stringify(view);
    expect(serialized).not.toContain(state.puzzle.differences[0]!.description);
  });

  it("handles Co-op wrong click (-5s), hint (-10s), and team clear bonus", () => {
    const now = 200_000;
    let state: SpotGameState = spotServerModule.initGame(
      makePlayers(2),
      {
        mode: "coop",
        difficulty: "easy",
        pictureStyle: "photos",
        rounds: 1,
        timePerRound: 90,
        hintCount: 2,
      },
      now
    );

    // Find an empty point far from all diff hitboxes to trigger a guaranteed miss
    let missX = 0.01;
    let missY = 0.01;
    for (let gx = 0.02; gx <= 0.98; gx += 0.05) {
      for (let gy = 0.02; gy <= 0.98; gy += 0.05) {
        const px = gx * state.puzzle.width;
        const py = gy * state.puzzle.height;
        const hitsAny = state.puzzle.differences.some((d) =>
          d.hitboxes.some((b) => Math.hypot(px - b.cx, py - b.cy) <= b.radius + 2)
        );
        if (!hitsAny) {
          missX = gx;
          missY = gy;
          break;
        }
      }
    }

    const beforeDeadline = state.phaseEndsAt;
    const missRes = spotServerModule.handleEvent(
      state,
      "p2",
      "click_spot",
      { x: missX, y: missY },
      now + 1000
    );
    state = missRes.state;
    expect(missRes.changed).toBe(true);
    expect(state.penaltySeconds).toBe(5);
    expect(state.phaseEndsAt).toBe(beforeDeadline - 5000);

    // Hint costs 10 seconds in Co-op
    const hintRes = spotServerModule.handleEvent(state, "p1", "use_hint", {}, now + 2000);
    state = hintRes.state;
    expect(hintRes.changed).toBe(true);
    expect(state.penaltySeconds).toBe(15);
    expect(state.phaseEndsAt).toBe(beforeDeadline - 15_000);
    expect(state.coopHints).toHaveLength(1);

    // Players click all differences together
    const diffCount = state.puzzle.differences.length;
    let p1Hits = 0;
    for (let i = 0; i < diffCount; i++) {
      const diff = state.puzzle.differences[i]!;
      const actor = i % 2 === 0 ? "p1" : "p2";
      if (actor === "p1") p1Hits++;
      const res = spotServerModule.handleEvent(
        state,
        actor,
        "click_spot",
        { x: diff.normX, y: diff.normY },
        now + 3000 + i * 200
      );
      state = res.state;
      expect(res.changed).toBe(true);
    }

    expect(state.phase).toBe("ROUND_REVEAL");
    expect(state.players.p1!.score).toBe(p1Hits * 100 + 50);
    expect(state.players.p2!.score).toBe((diffCount - p1Hits) * 100 + 50);

    const revealView = spotServerModule.viewFor(state, "p2") as {
      allDifferences?: unknown[];
    };
    expect(revealView.allDifferences).toHaveLength(diffCount);

    const nextRes = spotServerModule.handleEvent(state, "p1", "next_round", {}, now + 6000);
    expect(nextRes.finished).toBeDefined();
    expect(nextRes.finished!.rankings[0]!.score).toBeGreaterThanOrEqual(nextRes.finished!.rankings[1]!.score);
    expect(nextRes.finished!.awards.some((a) => a.title === "Eagle Eye")).toBe(true);
  });

  it("enforces Race scoring, 2s lockout, and first-finder bonuses", () => {
    const now = 500_000;
    let state = spotServerModule.initGame(
      makePlayers(2),
      {
        mode: "race",
        difficulty: "easy",
        pictureStyle: "photos",
        rounds: 1,
        timePerRound: 90,
        hintCount: 1,
      },
      now
    );

    // P1 finds difference 0 first
    const d0 = state.puzzle.differences[0]!;
    const hit1 = spotServerModule.handleEvent(
      state,
      "p1",
      "click_spot",
      { x: d0.normX, y: d0.normY },
      now + 1000
    );
    state = hit1.state;
    expect(state.players.p1!.score).toBeGreaterThanOrEqual(100);
    expect(state.players.p1!.firstFinds).toBe(1);

    // P2 finds difference 0 afterwards -> checked off private board, +0 claim points
    const hit2 = spotServerModule.handleEvent(
      state,
      "p2",
      "click_spot",
      { x: d0.normX, y: d0.normY },
      now + 2000
    );
    state = hit2.state;
    expect(state.players.p2!.score).toBe(0);
    expect(state.players.p2!.foundIds).toContain(d0.id);

    // Guarantee miss triggers -25 points and 2s lockout
    let missX = 0.01;
    let missY = 0.01;
    for (let gx = 0.02; gx <= 0.98; gx += 0.05) {
      for (let gy = 0.02; gy <= 0.98; gy += 0.05) {
        const px = gx * state.puzzle.width;
        const py = gy * state.puzzle.height;
        const hitsAny = state.puzzle.differences.some((d) =>
          d.hitboxes.some((b) => Math.hypot(px - b.cx, py - b.cy) <= b.radius + 2)
        );
        if (!hitsAny) {
          missX = gx;
          missY = gy;
          break;
        }
      }
    }

    const p1Before = state.players.p1!.score;
    const missRes = spotServerModule.handleEvent(
      state,
      "p1",
      "click_spot",
      { x: missX, y: missY },
      now + 3000
    );
    state = missRes.state;
    expect(state.players.p1!.score).toBe(p1Before - 25);
    expect(state.players.p1!.lockoutUntil).toBe(now + 5000);

    // Immediate tap 500ms later rejected due to lockout
    const lockedRes = spotServerModule.handleEvent(
      state,
      "p1",
      "click_spot",
      { x: state.puzzle.differences[1]!.normX, y: state.puzzle.differences[1]!.normY },
      now + 3500
    );
    expect(lockedRes.changed).toBe(false);
    expect(lockedRes.error).toContain("Locked out");
  });
});
