import { describe, expect, it } from "vitest";
import type { RoomPlayer } from "@ctp/shared";
import {
  imposterServerModule,
  isImposterGuessCorrect,
  isSingleWordClueValid,
  type ImposterState,
} from "./index.js";

function makePlayers(count = 4): RoomPlayer[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `p${i + 1}`,
    nickname: `Player ${i + 1}`,
    initials: `P${i + 1}`,
    isHost: i === 0,
    connected: true,
    ready: true,
    spectator: false,
    joinedAt: 1000 + i * 100,
    disconnectedAt: null,
  }));
}

describe("Imposter server module", () => {
  it("never leaks the secret word to the imposter in viewFor before ROUND_RESULT", () => {
    const players = makePlayers(4);
    const state = imposterServerModule.initGame(
      players,
      {
        ...imposterServerModule.defaultSettings,
        imposterCount: 1,
        imposterClueMode: "hint",
        rounds: 1,
      },
      1000
    );

    const impId = state.imposterIds[0];
    const crewId = players.find((p) => p.id !== impId)!.id;

    const impView = imposterServerModule.viewFor(state, impId) as Record<string, unknown>;
    const crewView = imposterServerModule.viewFor(state, crewId) as Record<string, unknown>;

    expect(impView.role).toBe("imposter");
    expect(impView.secretWord).toBeNull();
    expect(crewView.role).toBe("crew");
    expect(crewView.secretWord).toBe(state.secretWord.text);
    expect(JSON.stringify(impView)).not.toContain(state.secretWord.text);
  });

  it("blocks crew clues matching secret word but does not leak via imposter clue rejection", () => {
    const players = makePlayers(3);
    let state = imposterServerModule.initGame(
      players,
      { ...imposterServerModule.defaultSettings, cluePasses: 2, rounds: 1 },
      1000
    );
    state = {
      ...state,
      secretWord: { text: "Tiger", difficulty: "easy", hint: "Striped feline", aliases: [] },
    };
    for (const p of players) {
      const res = imposterServerModule.handleEvent(state, p.id, "seen_role", {}, 1100);
      state = res.state;
    }
    expect(state.phase).toBe("CLUES");

    const activeId = state.turnOrder[state.currentTurnIdx];
    const isActiveImp = state.imposterIds.includes(activeId);

    // Force test crew vs imposter behavior explicitly
    const crewId = players.find((p) => !state.imposterIds.includes(p.id))!.id;
    const impId = state.imposterIds[0];

    const crewTurnState: ImposterState = {
      ...state,
      turnOrder: [crewId, impId, players.find((p) => p.id !== crewId && p.id !== impId)!.id],
      currentTurnIdx: 0,
    };

    const crewLeak = imposterServerModule.handleEvent(
      crewTurnState,
      crewId,
      "submit_clue",
      { word: "tiger" },
      1200
    );
    expect(crewLeak.error).toMatch(/secret word/i);

    const impTurnState: ImposterState = { ...crewTurnState, currentTurnIdx: 1 };
    const impSameWord = imposterServerModule.handleEvent(
      impTurnState,
      impId,
      "submit_clue",
      { word: "tiger" },
      1300
    );
    expect(impSameWord.error).toBeUndefined();
  });

  it("runs a complete round through vote reveal, imposter guess, scoring, and results", () => {
    const players = makePlayers(3);
    let state = imposterServerModule.initGame(
      players,
      { ...imposterServerModule.defaultSettings, cluePasses: 2, rounds: 1 },
      1000
    );
    state = {
      ...state,
      secretWord: { text: "Pizza", difficulty: "easy", hint: "Cheesy slice", aliases: ["pie"] },
    };

    // Seen role
    for (const p of players) {
      state = imposterServerModule.handleEvent(state, p.id, "seen_role", {}, 1100).state;
    }
    expect(state.phase).toBe("CLUES");

    // 2 passes * 3 players = 6 clues
    const sampleWords = ["cheese", "crust", "oven", "slice", "italy", "tomato"];
    for (let i = 0; i < 6; i++) {
      const activeId = state.turnOrder[state.currentTurnIdx];
      const res = imposterServerModule.handleEvent(
        state,
        activeId,
        "submit_clue",
        { word: sampleWords[i] },
        1200 + i * 100
      );
      expect(res.error).toBeUndefined();
      state = res.state;
    }
    expect(state.phase).toBe("DISCUSSION");

    // Host starts voting from discussion
    state = imposterServerModule.handleEvent(state, "p1", "start_voting", {}, 2000).state;
    expect(state.phase).toBe("VOTING");

    const impId = state.imposterIds[0];
    const crewIds = players.map((p) => p.id).filter((id) => id !== impId);

    // Crew votes for imposter, imposter votes for crew[0]
    state = imposterServerModule.handleEvent(
      state,
      crewIds[0],
      "cast_vote",
      { targetId: impId, lock: true },
      2200
    ).state;
    state = imposterServerModule.handleEvent(
      state,
      crewIds[1],
      "cast_vote",
      { targetId: impId, lock: true },
      2300
    ).state;
    state = imposterServerModule.handleEvent(
      state,
      impId,
      "cast_vote",
      { targetId: crewIds[0], lock: true },
      2400
    ).state;
    expect(state.phase).toBe("VOTE_REVEAL");

    // Advance past VOTE_REVEAL deadline
    const tickRes = imposterServerModule.onTick!(state, state.phaseDeadline! + 10);
    state = tickRes.state;
    expect(state.phase).toBe("IMPOSTER_GUESS");

    // Imposter guesses wrong -> Crew wins (+2 +1 each for voting imposter = 3)
    state = imposterServerModule.handleEvent(
      state,
      impId,
      "guess_word",
      { guess: "Burger" },
      10000
    ).state;
    expect(state.phase).toBe("ROUND_RESULT");
    expect(state.phaseDeadline).toBeNull();
    // Waiting past any idle time does NOT auto-start next round or finish until host triggers next_round
    const waitTick = imposterServerModule.onTick!(state, 999_999);
    expect(waitTick.state.phase).toBe("ROUND_RESULT");
    expect(waitTick.finished).toBeUndefined();
    expect(state.roundWinner).toBe("crew");
    expect(state.scores[crewIds[0]]).toBe(3);
    expect(state.scores[crewIds[1]]).toBe(3);
    expect(state.scores[impId]).toBe(0);

    // Host explicitly triggers next_round / finish from ROUND_RESULT -> game finished
    const endRes = imposterServerModule.handleEvent(state, "p1", "next_round", {}, 10001);
    expect(endRes.finished).toBeDefined();
    expect(endRes.finished!.rankings[0].score).toBe(3);
  });

  it("handles imposter fuzzy guess matching and clue validation", () => {
    const word = {
      text: "Elephant",
      difficulty: "easy" as const,
      hint: "Big animal",
      aliases: ["pachyderm"],
    };
    expect(isImposterGuessCorrect("elephant", word)).toBe(true);
    expect(isImposterGuessCorrect("elephants", word)).toBe(true);
    expect(isImposterGuessCorrect("elephnt", word)).toBe(true); // 1 typo on 5+ chars
    expect(isImposterGuessCorrect("Pachyderm!", word)).toBe(true);
    expect(isImposterGuessCorrect("giraffe", word)).toBe(false);

    expect(isSingleWordClueValid("two words").ok).toBe(false);
    expect(isSingleWordClueValid("fast-car").ok).toBe(true);
  });

  it("supports sentence description mode while still blocking secret leaks for crew", () => {
    const players = makePlayers(3);
    let state = imposterServerModule.initGame(
      players,
      { ...imposterServerModule.defaultSettings, clueStyle: "sentence", rounds: 1 },
      1000
    );
    state = {
      ...state,
      secretWord: { text: "Pizza", difficulty: "easy", hint: "Cheesy slice", aliases: [] },
    };
    for (const p of players) {
      state = imposterServerModule.handleEvent(state, p.id, "seen_role", {}, 1100).state;
    }

    const crewId = players.find((p) => !state.imposterIds.includes(p.id))!.id;
    const crewState: ImposterState = {
      ...state,
      turnOrder: [crewId, ...players.map((p) => p.id).filter((id) => id !== crewId)],
      currentTurnIdx: 0,
    };

    const leak = imposterServerModule.handleEvent(
      crewState,
      crewId,
      "submit_clue",
      { word: "I love hot pizza on Fridays" },
      1200
    );
    expect(leak.error).toMatch(/secret word/i);

    const ok = imposterServerModule.handleEvent(
      crewState,
      crewId,
      "submit_clue",
      { word: "Delivered in a flat square cardboard box" },
      1300
    );
    expect(ok.error).toBeUndefined();
    expect(ok.state.clues[0].word).toBe("Delivered in a flat square cardboard box");
  });

  it("re-deals when sole imposter disconnects mid-round", () => {
    const players = makePlayers(4);
    const state = imposterServerModule.initGame(
      players,
      imposterServerModule.defaultSettings,
      1000
    );
    const impId = state.imposterIds[0];
    const res = imposterServerModule.onPlayerDisconnect!(state, impId, 2000);
    expect(res.changed).toBe(true);
    expect(res.state.phase).toBe("ROLE_REVEAL");
    expect(res.state.roundWinReason).toMatch(/voided/i);
  });

  it("stops after 1 clue pass and goes directly to asking host to start voting with 1-round finish", () => {
    const players = makePlayers(3);
    expect(imposterServerModule.defaultSettings.cluePasses).toBe(1);
    expect(imposterServerModule.defaultSettings.discussionTimerSec).toBe(120);

    let state = imposterServerModule.initGame(
      players,
      { ...imposterServerModule.defaultSettings, rounds: 1, discussionTimerSec: 0 },
      1000
    );
    state = {
      ...state,
      secretWord: { text: "Guitar", difficulty: "easy", hint: "Strings", aliases: [] },
    };

    for (const p of players) {
      state = imposterServerModule.handleEvent(state, p.id, "seen_role", {}, 1100).state;
    }
    expect(state.phase).toBe("CLUES");

    // 1 clue pass * 3 players = 3 clues -> directly enters DISCUSSION with no wait timer
    const clues = ["wood", "strings", "music"];
    for (let i = 0; i < 3; i++) {
      state = imposterServerModule.handleEvent(
        state,
        state.turnOrder[state.currentTurnIdx],
        "submit_clue",
        { word: clues[i] },
        1200 + i * 100
      ).state;
    }
    expect(state.phase).toBe("DISCUSSION");
    expect(state.phaseDeadline).toBeNull();

    // Host starts voting directly; if everyone skips with 1 imposter, round ends (no 2nd clue cycle)
    state = imposterServerModule.handleEvent(state, "p1", "start_voting", {}, 1600).state;
    expect(state.phase).toBe("VOTING");
    for (const p of players) {
      state = imposterServerModule.handleEvent(
        state,
        p.id,
        "cast_vote",
        { targetId: "skip", lock: true },
        1700
      ).state;
    }
    expect(state.phase).toBe("VOTE_REVEAL");
    state = imposterServerModule.onTick!(state, state.phaseDeadline! + 10).state;
    expect(state.phase).toBe("ROUND_RESULT");

    const endRes = imposterServerModule.handleEvent(state, "p1", "next_round", {}, 9000);
    expect(endRes.finished).toBeDefined();
  });
});
