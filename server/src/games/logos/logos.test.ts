import { describe, expect, it } from "vitest";
import type { RoomPlayer } from "@ctp/shared";
import { logoServerModule } from "./index.js";
import {
  buildBrandPattern,
  isBrandGuessCorrect,
  loadVerifiedBrands,
  normalizeBrandString,
} from "./brands.js";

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

describe("Guess the Logo server engine", () => {
  it("loads at least 200 verified simple-icons brands including Indian brands", () => {
    const brands = loadVerifiedBrands();
    expect(brands.length).toBeGreaterThanOrEqual(200);
    const names = new Set(brands.map((b) => b.name));
    expect(names.has("Tata")).toBe(true);
    expect(names.has("Zomato")).toBe(true);
    expect(names.has("Swiggy")).toBe(true);
    expect(names.has("Paytm")).toBe(true);
    expect(names.has("Jio")).toBe(true);
  });

  it("normalizes typed guesses, strips company suffixes, supports aliases, and allows 1 typo on 6+ char names", () => {
    const brands = loadVerifiedBrands();
    const starbucks = brands.find((b) => b.id === "starbucks")!;
    const xBrand = brands.find((b) => b.id === "x")!;
    const skoda = brands.find((b) => b.id === "skoda")!;
    const google = brands.find((b) => b.id === "google")!;

    expect(normalizeBrandString("Apple Inc.")).toBe("apple");
    expect(normalizeBrandString("The Coca-Cola Company")).toBe("cocacola");
    expect(isBrandGuessCorrect("Starbucks Corp.", starbucks)).toBe(true);
    expect(isBrandGuessCorrect("Starbuks", starbucks)).toBe(true); // 1 missing letter on 9-letter name
    expect(isBrandGuessCorrect("Twitter", xBrand)).toBe(true); // alias
    expect(isBrandGuessCorrect("skoda", skoda)).toBe(true); // diacritic folding
    expect(isBrandGuessCorrect("Gogle", google)).toBe(true); // 1 missing letter on 6-letter name
    expect(isBrandGuessCorrect("Microsoft", google)).toBe(false);
  });

  it("builds safe letter patterns without leaking characters", () => {
    expect(buildBrandPattern("McDonald's")).toBe("_ _ _ _ _ _ _ _ ' _");
    expect(buildBrandPattern("H&M")).toBe("_ & _");
  });

  it("never leaks brand name, slug, or correct option index to clients before REVEAL", () => {
    const players = makePlayers(2);
    let state = logoServerModule.initGame(
      players,
      {
        categories: ["Tech", "India"],
        rounds: 5,
        answerStyle: "multiple_choice",
        obscuringStyle: "blur",
        timePerLogo: 20,
        difficulty: "easy",
        allowHints: true,
      },
      1000
    );

    // Advance INTRO -> GUESS
    const tickRes = logoServerModule.onTick!(state, 3000);
    state = tickRes.state;
    expect(state.phase).toBe("GUESS");

    const viewP1 = logoServerModule.viewFor(state, "p1") as Record<string, unknown>;
    expect(viewP1.reveal).toBeNull();
    expect(viewP1.brandId).toBeUndefined();
    expect(viewP1.brandName).toBeUndefined();
    expect(viewP1.correctOptionIndex).toBeUndefined();
    expect(typeof viewP1.svgPath).toBe("string");
  });

  it("applies hint deductions with 20-point floor plus speed bonus and awards Hawk Eye", () => {
    const players = makePlayers(2);
    let state = logoServerModule.initGame(
      players,
      {
        categories: ["Tech", "India"],
        rounds: 5,
        answerStyle: "multiple_choice",
        obscuringStyle: "mixed",
        timePerLogo: 20,
        difficulty: "mixed_ramp",
        allowHints: true,
      },
      1000
    );
    state = logoServerModule.onTick!(state, 3000).state;

    // p1 buys all 4 hints (-15 -15 -25 -25 = -80 -> floor 20)
    for (const kind of ["category", "pattern", "first_letter", "clear_step"] as const) {
      const hRes = logoServerModule.handleEvent(state, "p1", "use_hint", { kind }, 3500);
      state = hRes.state;
    }

    const correctIdx = state.deck[0].correctOptionIndex!;
    const p1Guess = logoServerModule.handleEvent(
      state,
      "p1",
      "select_option",
      { optionIndex: correctIdx },
      4000
    );
    state = p1Guess.state;

    // p1 clarity = (1000 / 20000) + 0.25 = 0.30 -> speedBonus = round(50 * 0.70) = 35
    // base = max(20, 100 - 80) = 20 -> total 55
    expect(state.scores.p1).toBe(55);

    // p2 answers right without hints at t=5000 (clarity = 0.10 -> speedBonus = 45 -> total 145)
    const p2Guess = logoServerModule.handleEvent(
      state,
      "p2",
      "select_option",
      { optionIndex: correctIdx },
      5000
    );
    state = p2Guess.state;
    expect(state.phase).toBe("REVEAL");
    expect(state.scores.p2).toBe(145);

    // Skip remaining rounds via host skip/next until finish
    let finishedSummary = null;
    for (let i = 0; i < 4; i++) {
      state = logoServerModule.handleEvent(state, "p1", "next_logo", {}, 6000 + i * 1000).state;
      state = logoServerModule.onTick!(state, 8000 + i * 1000).state;
      state = logoServerModule.handleEvent(state, "p1", "skip_logo", {}, 8500 + i * 1000).state;
    }
    const endRes = logoServerModule.handleEvent(state, "p1", "next_logo", {}, 20000);
    finishedSummary = endRes.finished;
    expect(finishedSummary).toBeDefined();
    expect(finishedSummary!.rankings[0].playerId).toBe("p2");
    expect(finishedSummary!.awards.some((a) => a.title === "Hawk Eye" && a.playerId === "p2")).toBe(
      true
    );
  });

  it("enforces 3 wrong typed attempts and finishes round once exhausted", () => {
    const players = makePlayers(1);
    let state = logoServerModule.initGame(
      players,
      {
        categories: ["Tech"],
        rounds: 5,
        answerStyle: "typed",
        obscuringStyle: "blur",
        timePerLogo: 20,
        difficulty: "easy",
        allowHints: true,
      },
      1000
    );
    state = logoServerModule.onTick!(state, 3000).state;

    state = logoServerModule.handleEvent(state, "p1", "submit_typed", { text: "zzzznope1" }, 4000).state;
    expect(state.phase).toBe("GUESS");
    expect(state.attemptsUsedByPlayer.p1).toBe(1);

    state = logoServerModule.handleEvent(state, "p1", "submit_typed", { text: "zzzznope2" }, 4500).state;
    expect(state.phase).toBe("GUESS");
    expect(state.attemptsUsedByPlayer.p1).toBe(2);

    state = logoServerModule.handleEvent(state, "p1", "submit_typed", { text: "zzzznope3" }, 5000).state;
    expect(state.phase).toBe("REVEAL");
    expect(state.scores.p1).toBe(0);
  });

  it("supports Static (No Effects) mode and blocks clear_step hint when already sharp", () => {
    const players = makePlayers(1);
    let state = logoServerModule.initGame(
      players,
      {
        categories: ["Tech"],
        rounds: 5,
        answerStyle: "multiple_choice",
        obscuringStyle: "none",
        timePerLogo: 20,
        difficulty: "easy",
        allowHints: true,
      },
      1000
    );
    state = logoServerModule.onTick!(state, 3000).state;

    const view = logoServerModule.viewFor(state, "p1") as { obscuring: string };
    expect(view.obscuring).toBe("none");

    const clearRes = logoServerModule.handleEvent(
      state,
      "p1",
      "use_hint",
      { kind: "clear_step" },
      3500
    );
    expect(clearRes.changed).toBe(false);
    expect(clearRes.error).toMatch(/completely clear/i);

    const correctIdx = state.deck[0].correctOptionIndex!;
    const ansRes = logoServerModule.handleEvent(
      state,
      "p1",
      "select_option",
      { optionIndex: correctIdx },
      5000
    );
    expect(ansRes.state.scores.p1).toBe(145);
  });
});
