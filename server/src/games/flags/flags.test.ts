import { describe, expect, it } from "vitest";
import type { RoomPlayer } from "@ctp/shared";
import { flagServerModule, getStreakMultiplier } from "./index.js";
import {
  buildFlagDistractors,
  isCountryGuessCorrect,
  loadVerifiedCountries,
} from "./countries.js";

function makePlayers(count = 2): RoomPlayer[] {
  return Array.from({ length: count }, (_, idx) => ({
    id: `p${idx + 1}`,
    nickname: idx === 0 ? "Host" : `Player ${idx + 1}`,
    initials: `P${idx + 1}`,
    avatarId: "initials",
    isHost: idx === 0,
    connected: true,
    ready: true,
    spectator: false,
    joinedAt: idx + 1,
    disconnectedAt: null,
  }));
}

describe("Flag Frenzy server engine", () => {
  it("loads at least 150 verified 4x3 SVGs from flag-icons", () => {
    const countries = loadVerifiedCountries();
    expect(countries.length).toBeGreaterThanOrEqual(150);
    const india = countries.find((c) => c.code === "in")!;
    expect(india.flagSvg).toContain("<svg");
  });

  it("excludes lookalikes on Easy/Medium and prioritizes lookalikes on Hard", () => {
    const all = loadVerifiedCountries();
    const romania = all.find((c) => c.code === "ro")!;
    const indonesia = all.find((c) => c.code === "id")!;

    for (let i = 0; i < 10; i++) {
      const easyId = buildFlagDistractors(indonesia, "easy", all);
      expect(easyId.options).not.toContain("Monaco");
      expect(easyId.options).not.toContain("Poland");
    }

    const hardRo = buildFlagDistractors(romania, "hard", all);
    expect(hardRo.options).toContain("Chad");
    expect(hardRo.options).toContain("Andorra");
  });

  it("matches expert typed country aliases and minor typos", () => {
    const all = loadVerifiedCountries();
    const us = all.find((c) => c.code === "us")!;
    const gb = all.find((c) => c.code === "gb")!;
    const ci = all.find((c) => c.code === "ci")!;

    expect(isCountryGuessCorrect("USA", us)).toBe(true);
    expect(isCountryGuessCorrect("UK", gb)).toBe(true);
    expect(isCountryGuessCorrect("Ivory Coast", ci)).toBe(true);
    expect(isCountryGuessCorrect("Cote d'Ivoire", ci)).toBe(true);
    expect(isCountryGuessCorrect("Swizerland", all.find((c) => c.code === "ch")!)).toBe(true);
    expect(isCountryGuessCorrect("Japan", us)).toBe(false);
  });

  it("redacts country name/code before REVEAL", () => {
    const players = makePlayers(2);
    let state = flagServerModule.initGame(
      players,
      { level: "easy", flagCount: 5, useTierDefaultTimers: true, timePerFlag: 10 },
      1000
    );
    state = flagServerModule.onTick!(state, 3000).state;
    expect(state.phase).toBe("GUESS");

    const v1 = flagServerModule.viewFor(state, "p1") as Record<string, unknown>;
    expect(v1.reveal).toBeNull();
    expect(v1.code).toBeUndefined();
    expect(v1.name).toBeUndefined();
    expect(typeof v1.flagSvg).toBe("string");
  });

  it("computes streak multipliers (1, 1.5, 2, 3), resets on miss, and awards Streak Master", () => {
    expect(getStreakMultiplier(1)).toBe(1);
    expect(getStreakMultiplier(2)).toBe(1);
    expect(getStreakMultiplier(3)).toBe(1.5);
    expect(getStreakMultiplier(4)).toBe(1.5);
    expect(getStreakMultiplier(5)).toBe(2);
    expect(getStreakMultiplier(9)).toBe(2);
    expect(getStreakMultiplier(10)).toBe(3);

    const players = makePlayers(2);
    let state = flagServerModule.initGame(
      players,
      { level: "easy", flagCount: 5, useTierDefaultTimers: true, timePerFlag: 10 },
      1000
    );

    // Build 3-flag streak for p1 while p2 misses
    for (let i = 0; i < 3; i++) {
      state = flagServerModule.onTick!(state, state.phaseDeadline! + 50).state;
      const correctIdx = state.deck[state.roundIdx].correctOptionIndex!;
      const wrongIdx = (correctIdx + 1) % 4;
      state = flagServerModule.handleEvent(
        state,
        "p1",
        "select_option",
        { optionIndex: correctIdx },
        state.phaseStartedAt
      ).state;
      state = flagServerModule.handleEvent(
        state,
        "p2",
        "select_option",
        { optionIndex: wrongIdx },
        state.phaseStartedAt + 500
      ).state;
      expect(state.phase).toBe("REVEAL");
      if (i < 2) {
        state = flagServerModule.handleEvent(
          state,
          "p1",
          "next_flag",
          {},
          state.phaseStartedAt + 1000
        ).state;
      }
    }

    // Round 3 gives 100 * 1.5 + 20 = 170 -> total 120 + 120 + 170 = 410
    expect(state.streaks.p1).toBe(3);
    expect(state.streaks.p2).toBe(0);
    expect(state.scores.p1).toBe(410);

    // Skip final 2 flags via p1 wrong + next
    for (let i = 0; i < 2; i++) {
      state = flagServerModule.handleEvent(state, "p1", "next_flag", {}, 50000 + i * 5000).state;
      state = flagServerModule.onTick!(state, state.phaseDeadline! + 50).state;
      state = flagServerModule.handleEvent(state, "p1", "skip_flag", {}, state.phaseStartedAt + 100).state;
    }

    const endRes = flagServerModule.handleEvent(state, "p1", "next_flag", {}, 90000);
    expect(endRes.finished).toBeDefined();
    expect(endRes.finished!.rankings[0].playerId).toBe("p1");
    expect(
      endRes.finished!.awards.some((a) => a.title === "Streak Master" && a.playerId === "p1")
    ).toBe(true);
  });
});
