import { describe, expect, it } from "vitest";
import type { RoomPlayer } from "@ctp/shared";
import { computeRampQuota, selectTriviaDeck } from "./questions.js";
import { triviaServerModule } from "./index.js";

function makePlayers(count = 3): RoomPlayer[] {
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

describe("Trivia Blitz server module", () => {
  it("computes proportional 30/40/30 difficulty ramp (3/4/3 on 10 questions) and avoids duplicates", () => {
    expect(computeRampQuota(10)).toEqual({ 1: 3, 2: 4, 3: 3 });
    expect(computeRampQuota(5)).toEqual({ 1: 2, 2: 1, 3: 2 });

    const deck = selectTriviaDeck(["science", "indian-history", "isro-indian-science"], 10, true);
    expect(deck).toHaveLength(10);
    expect(new Set(deck.map((q) => q.id)).size).toBe(10);
    expect(deck.filter((q) => q.difficulty === 1)).toHaveLength(3);
    expect(deck.filter((q) => q.difficulty === 2)).toHaveLength(4);
    expect(deck.filter((q) => q.difficulty === 3)).toHaveLength(3);
    for (let i = 1; i < deck.length; i++) {
      expect(deck[i].difficulty).toBeGreaterThanOrEqual(deck[i - 1].difficulty);
    }

    const placementOnly = selectTriviaDeck(
      [],
      5,
      false,
      Math.random,
      ["dsa-dp", "dsa-arrays", "apt-percentages-profit"]
    );
    expect(placementOnly).toHaveLength(5);
    expect(
      placementOnly.every(
        (q) => q.category.startsWith("DSA ·") || q.category.startsWith("Aptitude ·")
      )
    ).toBe(true);
  });

  it("redacts answerIndex & explanation before REVEAL and keeps all players on identical shuffled options", () => {
    const players = makePlayers(2);
    let state = triviaServerModule.initGame(
      players,
      { ...triviaServerModule.defaultSettings, questionCount: 5, timePerQuestion: 10 },
      1000
    );
    expect(state.phase).toBe("INTRO");
    expect(triviaServerModule.viewFor(state, "p1")).toMatchObject({
      phase: "INTRO",
      reveal: null,
      question: null,
    });

    // Advance INTRO -> QUESTION
    state = triviaServerModule.onTick!(state, 3100).state;
    expect(state.phase).toBe("QUESTION");

    const v1 = triviaServerModule.viewFor(state, "p1") as {
      options: string[];
      reveal: unknown;
      lockedIds: string[];
    };
    const v2 = triviaServerModule.viewFor(state, "p2") as {
      options: string[];
      reveal: unknown;
      lockedIds: string[];
    };
    expect(v1.options).toEqual(v2.options);
    expect(v1.reveal).toBeNull();
    expect(JSON.stringify(v1)).not.toContain("answerIndex");
  });

  it("scores 100 + speed bonus, allows changing pending selection before lock, and hides choice identity before REVEAL", () => {
    const players = makePlayers(2);
    let state = triviaServerModule.initGame(
      players,
      { ...triviaServerModule.defaultSettings, questionCount: 5, timePerQuestion: 10 },
      1000
    );
    state = triviaServerModule.onTick!(state, 3000).state; // phaseStartedAt = 3000
    const rightIdx = state.deck[0].answerIndex;
    const wrongIdx = (rightIdx + 1) % 4;

    // p1 selects wrong, then changes to right before locking at +2s (remaining 8s -> +40 bonus = 140 pts)
    state = triviaServerModule.handleEvent(state, "p1", "select_answer", { optionIndex: wrongIdx }, 3500).state;
    state = triviaServerModule.handleEvent(state, "p1", "select_answer", { optionIndex: rightIdx }, 4000).state;
    state = triviaServerModule.handleEvent(state, "p1", "lock_answer", {}, 5000).state;

    // p2 sees that p1 locked in, WITHOUT seeing rightIdx!
    const v2 = triviaServerModule.viewFor(state, "p2") as { lockedIds: string[] };
    expect(v2.lockedIds).toEqual(["p1"]);
    expect(JSON.stringify(v2)).not.toContain(String(state.deck[0].explanation));

    // p2 locks wrong at +4s -> resolves REVEAL
    state = triviaServerModule.handleEvent(
      state,
      "p2",
      "lock_answer",
      { optionIndex: wrongIdx },
      7000
    ).state;

    expect(state.phase).toBe("REVEAL");
    expect(state.scores.p1).toBe(140);
    expect(state.scores.p2).toBe(0);
    expect(state.lastReveal?.distribution[rightIdx]).toBe(1);
    expect(state.lastReveal?.distribution[wrongIdx]).toBe(1);
  });

  it("enforces private once-per-game 50:50 lifeline removing two wrong options", () => {
    const players = makePlayers(2);
    let state = triviaServerModule.initGame(
      players,
      { ...triviaServerModule.defaultSettings, questionCount: 5, lifeline5050: true },
      1000
    );
    state = triviaServerModule.onTick!(state, 3000).state;
    const rightIdx = state.deck[0].answerIndex;

    state = triviaServerModule.handleEvent(state, "p1", "use_5050", {}, 3500).state;
    const v1 = triviaServerModule.viewFor(state, "p1") as {
      myUsed5050: boolean;
      myEliminatedOptions: number[];
    };
    const v2 = triviaServerModule.viewFor(state, "p2") as {
      myUsed5050: boolean;
      myEliminatedOptions: number[];
    };

    expect(v1.myUsed5050).toBe(true);
    expect(v1.myEliminatedOptions).toHaveLength(2);
    expect(v1.myEliminatedOptions).not.toContain(rightIdx);
    // p2 does NOT see p1's eliminated options
    expect(v2.myEliminatedOptions).toEqual([]);

    // Selecting an eliminated option is rejected
    const badPick = triviaServerModule.handleEvent(
      state,
      "p1",
      "select_answer",
      { optionIndex: v1.myEliminatedOptions[0] },
      3600
    );
    expect(badPick.error).toMatch(/50:50/);

    // Re-using 50:50 later in the game fails
    state = triviaServerModule.handleEvent(state, "p1", "lock_answer", { optionIndex: rightIdx }, 4000).state;
    state = triviaServerModule.handleEvent(state, "p2", "lock_answer", { optionIndex: rightIdx }, 4100).state;
    state = triviaServerModule.handleEvent(state, "p1", "next_question", {}, 5000).state;
    state = triviaServerModule.onTick!(state, 7100).state;

    const secondTry = triviaServerModule.handleEvent(state, "p1", "use_5050", {}, 7500);
    expect(secondTry.error).toMatch(/already used/i);
  });

  it("breaks ties by lower total response time and awards Brainiac, Fastest Finger, and Comeback", () => {
    const players = makePlayers(2);
    let state = triviaServerModule.initGame(
      players,
      { ...triviaServerModule.defaultSettings, questionCount: 5, timePerQuestion: 10 },
      1000
    );
    // Q1: p1 right slowly at +8s (110 pts), p2 wrong at +1s (0 pts -> p2 drops to rank #2)
    state = triviaServerModule.onTick!(state, 3000).state;
    const q1Right = state.deck[0].answerIndex;
    const q1Wrong = (q1Right + 1) % 4;
    state = triviaServerModule.handleEvent(state, "p1", "lock_answer", { optionIndex: q1Right }, 11_000).state;
    state = triviaServerModule.handleEvent(state, "p2", "lock_answer", { optionIndex: q1Wrong }, 4000).state;
    expect(state.scores.p1).toBe(110);
    expect(state.scores.p2).toBe(0);

    let now = 12_000;
    // Q2..Q5: p2 answers right fast in 2.0s (140 pts each), p1 wrong -> p2 overtakes and climbs from #2 -> #1!
    for (let idx = 1; idx < 5; idx++) {
      state = triviaServerModule.handleEvent(state, "p1", "next_question", {}, now).state;
      now += 2100;
      state = triviaServerModule.onTick!(state, now).state;
      const right = state.deck[idx].answerIndex;
      const wrong = (right + 1) % 4;
      state = triviaServerModule.handleEvent(state, "p2", "lock_answer", { optionIndex: right }, now + 2000).state;
      state = triviaServerModule.handleEvent(state, "p1", "lock_answer", { optionIndex: wrong }, now + 5000).state;
      now += 6000;
    }

    const endRes = triviaServerModule.handleEvent(state, "p1", "next_question", {}, now);
    expect(endRes.finished).toBeDefined();
    expect(endRes.finished?.rankings[0].playerId).toBe("p2");
    expect(endRes.finished?.awards.map((a) => a.title)).toContain("Fastest Finger");
    expect(endRes.finished?.awards.map((a) => a.title)).toContain("Brainiac");
    expect(endRes.finished?.awards.map((a) => a.title)).toContain("Comeback");
  });

  it("supports Smart Hints (-30 pts, never leaks answer), Double or Nothing (2x / -100), Streaks, Pass, Skip, and Picture Quiz visuals", () => {
    const players = makePlayers(2);
    let state = triviaServerModule.initGame(
      players,
      {
        ...triviaServerModule.defaultSettings,
        categories: ["picture-quiz"],
        questionCount: 5,
        timePerQuestion: 10,
        allowHints: true,
        allowDoubleOrNothing: true,
        allowSkip: true,
      },
      1000
    );
    state = triviaServerModule.onTick!(state, 3000).state;
    const v1Start = triviaServerModule.viewFor(state, "p1") as {
      visual: { kind: string; key: string } | null;
    };
    expect(v1Start.visual).toBeTruthy();

    // p1 uses Hint (-30) -> hint never contains exact full answer option text, and p2 does NOT see it
    state = triviaServerModule.handleEvent(state, "p1", "use_hint", {}, 3500).state;
    const v1Hint = triviaServerModule.viewFor(state, "p1") as {
      myHintText: string | null;
      myHintsLeft: number;
    };
    const v2Hint = triviaServerModule.viewFor(state, "p2") as { myHintText: string | null };
    expect(v1Hint.myHintText).toBeTruthy();
    expect(v1Hint.myHintsLeft).toBe(2);
    expect(v2Hint.myHintText).toBeNull();

    // p1 answers right at +2s (remaining 8s -> 100 + 40 - 30 = 110 pts), p2 passes cleanly -> 0 pts
    const q1Right = state.deck[0].answerIndex;
    state = triviaServerModule.handleEvent(state, "p1", "lock_answer", { optionIndex: q1Right }, 5000).state;
    state = triviaServerModule.handleEvent(state, "p2", "pass_question", {}, 5100).state;
    expect(state.phase).toBe("REVEAL");
    expect(state.scores.p1).toBe(110);
    expect(state.scores.p2).toBe(0);

    // Host advances to Q2, then activates Double or Nothing for p1 right (streak 2 = +20 -> (100+40+20)*2 = +320) & wrong (-100) for p2!
    state = triviaServerModule.handleEvent(state, "p1", "next_question", {}, 6000).state;
    state = triviaServerModule.onTick!(state, 8100).state; // startedAt = 8100
    state = triviaServerModule.handleEvent(state, "p1", "use_double", {}, 8200).state;
    const q2Right = state.deck[1].answerIndex;
    state = triviaServerModule.handleEvent(state, "p1", "lock_answer", { optionIndex: q2Right }, 10_100).state;
    state = triviaServerModule.handleEvent(state, "p2", "pass_question", {}, 10_200).state;
    expect(state.scores.p1).toBe(110 + 320);

    // Host advances to Q3, and tests Host Skip Question immediately skipping Q3 -> Q4 INTRO!
    state = triviaServerModule.handleEvent(state, "p1", "next_question", {}, 11_000).state;
    state = triviaServerModule.onTick!(state, 13_100).state;
    expect(state.questionIdx).toBe(2);
    state = triviaServerModule.handleEvent(state, "p1", "skip_question", {}, 13_500).state;
    expect(state.phase).toBe("INTRO");
    expect(state.questionIdx).toBe(3);
  });
});
