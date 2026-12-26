import { describe, expect, it } from "vitest";
import type { RoomPlayer } from "@ctp/shared";
import { wordChainServerModule } from "./index.js";

function makePlayers(count = 3): RoomPlayer[] {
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

describe("Word Chain server module", () => {
  it("enforces specific rejection reasons without costing lives and scales minimum length", () => {
    const players = makePlayers(2);
    let state = wordChainServerModule.initGame(
      players,
      {
        ...wordChainServerModule.defaultSettings,
        mode: "chosen_letter",
        chosenLetter: "A",
        minLengthCap: 6,
      },
      1000
    );

    const firstPid = state.activePlayerId;

    // Invalid characters
    const badChars = wordChainServerModule.handleEvent(
      state,
      firstPid,
      "submit_word",
      { word: "ant1!" },
      1100
    );
    expect(badChars.error).toBe("Letters only (A-Z)");
    expect(badChars.state.lives[firstPid]).toBe(1);

    // Wrong starting letter
    const wrongStart = wordChainServerModule.handleEvent(
      state,
      firstPid,
      "submit_word",
      { word: "bat" },
      1200
    );
    expect(wrongStart.error).toBe("Must start with A");

    // Too short
    const tooShort = wordChainServerModule.handleEvent(
      state,
      firstPid,
      "submit_word",
      { word: "an" },
      1300
    );
    expect(tooShort.error).toBe("Needs at least 3 letters");

    // Not in dictionary
    const notInDict = wordChainServerModule.handleEvent(
      state,
      firstPid,
      "submit_word",
      { word: "azqxw" },
      1400
    );
    expect(notInDict.error).toBe("Not in dictionary");

    // Valid words scale min length after 4 words
    const words = ["ant", "art", "ask", "ape"];
    for (let i = 0; i < 4; i++) {
      const pid = state.activePlayerId;
      const res = wordChainServerModule.handleEvent(
        state,
        pid,
        "submit_word",
        { word: words[i] },
        1500 + i * 100
      );
      expect(res.error).toBeUndefined();
      state = res.state;
    }

    // 5th word now requires 4 letters
    const shortFifth = wordChainServerModule.handleEvent(
      state,
      state.activePlayerId,
      "submit_word",
      { word: "ace" },
      2000
    );
    expect(shortFifth.error).toBe("Needs at least 4 letters");

    // Duplicate word rejected
    const dup = wordChainServerModule.handleEvent(
      state,
      state.activePlayerId,
      "submit_word",
      { word: "able" },
      2100
    );
    state = dup.state;
    const dupRetry = wordChainServerModule.handleEvent(
      state,
      state.activePlayerId,
      "submit_word",
      { word: "able" },
      2200
    );
    expect(dupRetry.error).toBe("Already used");
  });

  it("supports Gen Z slang toggle", () => {
    const players = makePlayers(2);
    const onState = wordChainServerModule.initGame(
      players,
      {
        ...wordChainServerModule.defaultSettings,
        mode: "chosen_letter",
        chosenLetter: "S",
        allowGenZ: true,
      },
      1000
    );
    const okRes = wordChainServerModule.handleEvent(
      onState,
      onState.activePlayerId,
      "submit_word",
      { word: "skibidi" },
      1100
    );
    expect(okRes.error).toBeUndefined();

    const offState = wordChainServerModule.initGame(
      players,
      {
        ...wordChainServerModule.defaultSettings,
        mode: "chosen_letter",
        chosenLetter: "S",
        allowGenZ: false,
      },
      1000
    );
    const rejectRes = wordChainServerModule.handleEvent(
      offState,
      offState.activePlayerId,
      "submit_word",
      { word: "skibidi" },
      1100
    );
    expect(rejectRes.error).toBe("Not in dictionary");
  });

  it("handles timeout life loss, elimination, scoring, and awards", () => {
    const players = makePlayers(3);
    let state = wordChainServerModule.initGame(
      players,
      {
        ...wordChainServerModule.defaultSettings,
        mode: "chosen_letter",
        chosenLetter: "C",
        lives: 1,
      },
      1000
    );

    // First active player plays "cat", second plays "camel", third times out -> eliminated!
    const firstId = state.activePlayerId;
    state = wordChainServerModule.handleEvent(state, firstId, "submit_word", { word: "cat" }, 1500).state;
    const secondId = state.activePlayerId;
    state = wordChainServerModule.handleEvent(state, secondId, "submit_word", { word: "camel" }, 2000).state;
    const thirdId = state.activePlayerId;
    const tick1 = wordChainServerModule.onTick!(state, state.turnDeadline + 1);
    state = tick1.state;
    expect(state.aliveIds).not.toContain(thirdId);
    expect(tick1.finished).toBeUndefined();

    // firstId times out -> secondId wins!
    const tick2 = wordChainServerModule.onTick!(state, state.turnDeadline + 1);
    expect(tick2.finished).toBeDefined();
    expect(tick2.finished!.rankings[0].playerId).toBe(secondId);
    expect(tick2.finished!.rankings[0].score).toBe(10);
    expect(tick2.finished!.rankings[1].score).toBe(5);
    expect(tick2.finished!.rankings[2].score).toBe(3);
    expect(tick2.finished!.awards.some((a) => a.title === "Wordsmith")).toBe(true);
  });

  it("enforces banned letters, never bans all vowels, and handles elimination rounds", () => {
    const players = makePlayers(2);
    const bannedState = wordChainServerModule.initGame(
      players,
      {
        ...wordChainServerModule.defaultSettings,
        mode: "banned_letters",
        bannedLettersCount: 4,
      },
      1000
    );
    expect(bannedState.bannedLetters.length).toBe(4);
    const unbannedVowels = ["A", "E", "I", "O", "U"].filter(
      (v) => !bannedState.bannedLetters.includes(v)
    );
    expect(unbannedVowels.length).toBeGreaterThanOrEqual(2);

    // Elimination mode: 1 turn per round, p1 plays word, p2 times out (0 score) -> p2 eliminated
    let elimState = wordChainServerModule.initGame(
      players,
      {
        ...wordChainServerModule.defaultSettings,
        mode: "elimination",
        turnsPerRound: 1,
      },
      1000
    );
    const req = elimState.requiredStartLetter!;
    const sample = req === "A" ? "apple" : `${req.toLowerCase()}able`;
    // Use guaranteed valid word from dictionary by forcing chosen start letter or testing simple letter
    elimState = { ...elimState, requiredStartLetter: "A" };
    const firstElim = elimState.activePlayerId;
    elimState = wordChainServerModule.handleEvent(
      elimState,
      firstElim,
      "submit_word",
      { word: "apple" },
      1200
    ).state;
    const endTick = wordChainServerModule.onTick!(elimState, elimState.turnDeadline + 1);
    expect(endTick.finished).toBeDefined();
    expect(endTick.finished!.rankings[0].playerId).toBe(firstElim);
  });

  it("supports minimum starting word length up to 12, random vs last-letter rule, and selective timer decay after N rounds", () => {
    const players = makePlayers(2);
    let state = wordChainServerModule.initGame(
      players,
      {
        ...wordChainServerModule.defaultSettings,
        mode: "classic",
        letterRule: "random",
        minWordLength: 5,
        minLengthCap: 12,
        turnTimerSec: 30,
        timerDecayEnabled: true,
        timerDecayAfterRounds: 3,
        timerDecayAmountSec: 5,
      },
      1000
    );

    // Enforces minWordLength=5 immediately on turn 1
    state = { ...state, requiredStartLetter: "A" };
    const tooShort = wordChainServerModule.handleEvent(
      state,
      state.activePlayerId,
      "submit_word",
      { word: "ants" },
      1100
    );
    expect(tooShort.error).toBe("Needs at least 5 letters");

    // Plays 6 valid 6+ letter words across 3 full rounds (2 players * 3 rounds = 6 turns)
    const sixPlusWords: Record<string, string[]> = {
      A: ["animal", "answer", "artist", "autumn", "anchor", "action"],
      B: ["banana", "basket", "butter", "bridge", "button", "bright"],
      C: ["castle", "camera", "candle", "cookie", "circle", "coffee"],
      D: ["dragon", "dinner", "desert", "doctor", "donkey", "dollar"],
      E: ["engine", "energy", "empire", "eleven", "eraser", "escape"],
      F: ["forest", "flower", "friend", "future", "fridge", "falcon"],
      G: ["garden", "guitar", "galaxy", "garlic", "gloves", "gentle"],
      H: ["hammer", "helmet", "honest", "horror", "harbor", "heaven"],
      I: ["island", "income", "insect", "inside", "invite", "impact"],
      J: ["jacket", "jungle", "joyful", "jersey", "jigsaw", "junior"],
      K: ["kettle", "kernel", "knight", "kitten", "keypad", "keeper"],
      L: ["laptop", "ladder", "lemony", "letter", "listen", "little"],
      M: ["monkey", "magnet", "mirror", "marker", "market", "marble"],
      N: ["nature", "napkin", "needle", "number", "native", "narrow"],
      O: ["orange", "object", "office", "option", "oxygen", "origin"],
      P: ["planet", "pencil", "pocket", "pepper", "people", "purple"],
      R: ["rocket", "rabbit", "reason", "record", "resort", "ribbon"],
      S: ["silver", "summer", "stream", "school", "shadow", "simple"],
      T: ["ticket", "target", "temple", "tunnel", "travel", "tomato"],
      U: ["unique", "update", "upward", "urgent", "usable", "utopia"],
      V: ["valley", "velvet", "victim", "vision", "volume", "voyage"],
      W: ["window", "winter", "wallet", "wonder", "wisdom", "worker"],
      Y: ["yellow", "yogurt", "yonder", "yearly", "younger", "yawned"],
    };
    const usedPerLetter: Record<string, number> = {};

    for (let turn = 1; turn <= 6; turn++) {
      // Rounds 1-3 stay at 30s
      expect(state.turnTotalSec).toBe(30);
      const letter = state.requiredStartLetter ?? "A";
      const list = sixPlusWords[letter] ?? ["action", "animal", "answer", "artist", "autumn", "anchor"];
      const idx = usedPerLetter[letter] ?? 0;
      usedPerLetter[letter] = idx + 1;
      const word = list[idx];
      const res = wordChainServerModule.handleEvent(
        state,
        state.activePlayerId,
        "submit_word",
        { word },
        1000 + turn * 200
      );
      expect(res.error).toBeUndefined();
      state = res.state;
    }

    // Min length scaled to 6 after 4 words
    expect((wordChainServerModule.viewFor(state, "p1") as { minLength: number }).minLength).toBe(6);
    // After 3 rounds (entering Round 4), timer reduces by 5s -> 25s!
    expect(state.chainRound).toBe(4);
    expect(state.turnTotalSec).toBe(25);
  });

  it("accepts icecream and extra everyday single-word entries even with Gen Z toggle off", () => {
    const players = makePlayers(2);
    let state = wordChainServerModule.initGame(
      players,
      {
        ...wordChainServerModule.defaultSettings,
        letterRule: "last_letter",
        allowGenZ: false,
      },
      1000
    );
    state = { ...state, requiredStartLetter: "I" };
    const iceRes = wordChainServerModule.handleEvent(
      state,
      state.activePlayerId,
      "submit_word",
      { word: "icecream" },
      1100
    );
    expect(iceRes.error).toBeUndefined();
    expect(iceRes.state.requiredStartLetter).toBe("M");

    const masalaRes = wordChainServerModule.handleEvent(
      iceRes.state,
      iceRes.state.activePlayerId,
      "submit_word",
      { word: "masaladosa" },
      1300
    );
    expect(masalaRes.error).toBeUndefined();
  });
});
