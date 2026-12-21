import { describe, expect, it } from "vitest";
import type { RoomPlayer } from "@ctp/shared";
import { emojiServerModule } from "./index.js";
import {
  buildEmojiBlanks,
  evaluateEmojiGuess,
  loadEmojiPuzzles,
} from "./puzzles.js";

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

describe("Emoji Decoder server engine", () => {
  it("loads at least 300 puzzles across all 8 categories", () => {
    const puzzles = loadEmojiPuzzles();
    expect(puzzles.length).toBeGreaterThanOrEqual(300);
    const categories = new Set(puzzles.map((p) => p.category));
    expect(categories.size).toBe(8);
  });

  it("builds blanks without revealing letters unless first_letters hint is unlocked", () => {
    expect(buildEmojiBlanks("The Lion King", false)).toBe("_ _ _   ·   _ _ _ _   ·   _ _ _ _");
    expect(buildEmojiBlanks("The Lion King", true)).toBe("T _ _   ·   L _ _ _   ·   K _ _ _");
  });

  it("evaluates exact answers, aliases, small typos, 'so close!' hits, and misses", () => {
    const puzzles = loadEmojiPuzzles();
    const spiderman = puzzles.find((p) => p.answer === "Spider-Man")!;
    const ddlj = puzzles.find((p) => p.answer === "Dilwale Dulhania Le Jayenge")!;

    expect(evaluateEmojiGuess("spiderman", spiderman)).toBe("correct");
    expect(evaluateEmojiGuess("spider man", spiderman)).toBe("correct");
    expect(evaluateEmojiGuess("spidr man", spiderman)).toBe("correct"); // 1-typo tolerance on 6+ chars
    expect(evaluateEmojiGuess("spdr man", spiderman)).toBe("close"); // very close
    expect(evaluateEmojiGuess("batman", spiderman)).toBe("wrong");
    expect(evaluateEmojiGuess("ddlj", ddlj)).toBe("correct"); // alias
  });

  it("never leaks answer or explanation before REVEAL", () => {
    const players = makePlayers(2);
    let state = emojiServerModule.initGame(
      players,
      {
        rounds: 5,
        timePerPuzzle: 30,
        categories: ["Movies"],
        difficulty: "easy",
        hintsEnabled: true,
      },
      1000
    );
    state = emojiServerModule.onTick!(state, 3000).state;
    expect(state.phase).toBe("SOLVE");

    const v1 = emojiServerModule.viewFor(state, "p1") as Record<string, unknown>;
    expect(v1.reveal).toBeNull();
    expect(v1.answer).toBeUndefined();
    expect(v1.explanation).toBeUndefined();
    expect(typeof v1.emojis).toBe("string");
  });

  it("scores linear time decay (1.0 -> 0.5), -30%/-20% hint deductions, +25 first solver, and Mind Reader award", () => {
    const players = makePlayers(2);
    let state = emojiServerModule.initGame(
      players,
      {
        rounds: 5,
        timePerPuzzle: 30,
        categories: ["Movies", "Food"],
        difficulty: "easy",
        hintsEnabled: true,
      },
      1000
    );
    state = emojiServerModule.onTick!(state, 3000).state;
    const answer0 = state.deck[0].answer;

    // p1 answers immediately at t=3000 (0 elapsed -> 1.0 factor, no hints, first solver -> 100 + 25 = 125)
    state = emojiServerModule.handleEvent(state, "p1", "submit_guess", { text: answer0 }, 3000).state;
    expect(state.scores.p1).toBe(125);
    expect(state.phase).toBe("SOLVE");

    // p2 buys emoji_meaning hint (-20% = 0.80 factor) and solves at midpoint (elapsed = 15s -> timeFactor 0.75)
    state = emojiServerModule.handleEvent(state, "p2", "use_hint", { kind: "emoji_meaning" }, 12000).state;
    state = emojiServerModule.handleEvent(state, "p2", "submit_guess", { text: answer0 }, 18000).state;
    // round(100 * 0.75 * 0.80) = 60
    expect(state.scores.p2).toBe(60);
    expect(state.phase).toBe("REVEAL");

    // Finish remaining rounds via skip
    for (let i = 0; i < 4; i++) {
      state = emojiServerModule.handleEvent(state, "p1", "next_puzzle", {}, 20000 + i * 3000).state;
      state = emojiServerModule.onTick!(state, 22000 + i * 3000).state;
      state = emojiServerModule.handleEvent(state, "p1", "skip_puzzle", {}, 22500 + i * 3000).state;
    }
    const endRes = emojiServerModule.handleEvent(state, "p1", "next_puzzle", {}, 50000);
    expect(endRes.finished).toBeDefined();
    expect(endRes.finished!.rankings[0].playerId).toBe("p1");
    expect(endRes.finished!.awards.some((a) => a.title === "Mind Reader" && a.playerId === "p1")).toBe(
      true
    );
  });

  it("supports 4-choice Options Mode (answerMode: 'options')", () => {
    let state = emojiServerModule.initGame(
      makePlayers(2),
      {
        rounds: 5,
        timePerPuzzle: 30,
        categories: ["Movies"],
        difficulty: "easy",
        answerMode: "options",
        hintsEnabled: true,
      },
      1000
    );
    state = emojiServerModule.onTick!(state, 3000).state;
    const view1 = emojiServerModule.viewFor(state, "p1") as {
      answerMode: string;
      options: string[] | null;
      blanks: string | null;
    };
    expect(view1.answerMode).toBe("options");
    expect(view1.blanks).toBeNull();
    expect(view1.options).toHaveLength(4);
    expect(new Set(view1.options).size).toBe(4);

    const correctIdx = view1.options!.findIndex(
      (opt) => opt.toLowerCase() === state.deck[0].answer.toLowerCase()
    );
    const wrongIdx = view1.options!.findIndex((_, i) => i !== correctIdx);
    expect(correctIdx).toBeGreaterThanOrEqual(0);

    // p1 picks correct option -> +125 pts, p2 picks wrong option -> 0 pts & REVEAL
    state = emojiServerModule.handleEvent(state, "p1", "submit_option", { optionIndex: correctIdx }, 3000).state;
    expect(state.scores.p1).toBe(125);
    expect(state.phase).toBe("SOLVE");

    state = emojiServerModule.handleEvent(state, "p2", "submit_option", { optionIndex: wrongIdx }, 4000).state;
    expect(state.scores.p2).toBe(0);
    expect(state.phase).toBe("REVEAL");
  });
});
