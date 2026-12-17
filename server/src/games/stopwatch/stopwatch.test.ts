import { describe, expect, it } from "vitest";
import type { RoomPlayer } from "@ctp/shared";
import { stopwatchServerModule } from "./index.js";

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

describe("Stopwatch Challenge server module", () => {
  it("enforces timing fairness clamping, 0.01s resolution, and hides peer/secret values before REVEAL", () => {
    const players = makePlayers(2);
    let state = stopwatchServerModule.initGame(
      players,
      { ...stopwatchServerModule.defaultSettings, mode: "target", rounds: 1 },
      1000
    );
    state = { ...state, targetSec: 5.0 };

    // Start both players
    state = stopwatchServerModule.handleEvent(state, "p1", "start_clock", {}, 2000).state;
    state = stopwatchServerModule.handleEvent(state, "p2", "start_clock", {}, 2000).state;

    // Negative time rejected
    const badStop = stopwatchServerModule.handleEvent(
      state,
      "p1",
      "stop_clock",
      { elapsedMs: -50 },
      7000
    );
    expect(badStop.error).toMatch(/invalid/i);

    // Impossible high claim (99,000ms when server window is 5,000ms) clamped cleanly to 5.00s
    state = stopwatchServerModule.handleEvent(
      state,
      "p1",
      "stop_clock",
      { elapsedMs: 99_000 },
      7000
    ).state;

    // Before p2 submits, p2's viewFor MUST NOT leak p1's time!
    const p2ViewMid = stopwatchServerModule.viewFor(state, "p2") as {
      reveal: unknown;
      submittedIds: string[];
      myAttempt: unknown;
    };
    expect(p2ViewMid.reveal).toBeNull();
    expect(p2ViewMid.submittedIds).toEqual(["p1"]);
    expect(JSON.stringify(p2ViewMid)).not.toContain("5.0");

    // p2 stops at 4.80s -> p1 (exact 5.00s) wins +1
    state = stopwatchServerModule.handleEvent(
      state,
      "p2",
      "stop_clock",
      { elapsedMs: 4800 },
      6800
    ).state;
    expect(state.phase).toBe("REVEAL");
    expect(state.scores.p1).toBe(1);
    expect(state.scores.p2).toBe(0);
    expect(state.lastReveal?.attempts.find((a) => a.playerId === "p1")?.elapsedSec).toBe(5);
    expect(state.lastReveal?.attempts.find((a) => a.playerId === "p2")?.deltaSec).toBe(-0.2);

    const endRes = stopwatchServerModule.handleEvent(state, "p1", "next_round", {}, 8000);
    expect(endRes.finished).toBeDefined();
    expect(endRes.finished?.rankings[0].playerId).toBe("p1");
  });

  it("supports Guess the Time hiding runner time before reveal and awarding runner when all miss by >10%", () => {
    const players = makePlayers(3);
    let state = stopwatchServerModule.initGame(
      players,
      { ...stopwatchServerModule.defaultSettings, mode: "guess_the_time", rounds: 2 },
      1000
    );
    state = stopwatchServerModule.handleEvent(state, "p1", "start_clock", {}, 2000).state;
    state = stopwatchServerModule.handleEvent(
      state,
      "p1",
      "stop_clock",
      { elapsedMs: 10_000 },
      12_000
    ).state;
    expect(state.phase).toBe("GUESS_INPUT");

    // Strictly redacted before reveal
    const viewP2 = stopwatchServerModule.viewFor(state, "p2") as { runnerElapsedSec: number | null };
    expect(viewP2.runnerElapsedSec).toBeNull();

    // p2 guesses 5.0s (50% off), p3 guesses 8.0s (20% off) -> p3 wins +1 AND runner p1 wins +1 (nobody within 10%)
    state = stopwatchServerModule.handleEvent(state, "p2", "submit_guess", { guessSec: 5 }, 13_000).state;
    state = stopwatchServerModule.handleEvent(state, "p3", "submit_guess", { guessSec: 8 }, 13_500).state;
    expect(state.phase).toBe("REVEAL");
    expect(state.scores.p3).toBe(1);
    expect(state.scores.p1).toBe(1);
  });

  it("handles Exact Time pot escalation & win, plus Ladder 3-rung progression", () => {
    const players = makePlayers(2);
    let exactState = stopwatchServerModule.initGame(
      players,
      {
        ...stopwatchServerModule.defaultSettings,
        mode: "exact_time",
        exactPreset: "5",
        tolerance: "tight",
        exactGoalPoints: 3,
      },
      1000
    );
    // p1 misses (4.5s vs 5.0s) -> pot grows 1 -> 2
    exactState = stopwatchServerModule.handleEvent(exactState, "p1", "start_clock", {}, 2000).state;
    exactState = stopwatchServerModule.handleEvent(
      exactState,
      "p1",
      "stop_clock",
      { elapsedMs: 4500 },
      6500
    ).state;
    expect(exactState.exactPot).toBe(2);
    exactState = stopwatchServerModule.handleEvent(exactState, "p1", "next_round", {}, 7000).state;

    // p2 misses -> pot grows 2 -> 3
    exactState = stopwatchServerModule.handleEvent(exactState, "p2", "start_clock", {}, 8000).state;
    exactState = stopwatchServerModule.handleEvent(
      exactState,
      "p2",
      "stop_clock",
      { elapsedMs: 4000 },
      12_000
    ).state;
    expect(exactState.exactPot).toBe(3);
    exactState = stopwatchServerModule.handleEvent(exactState, "p1", "next_round", {}, 12_500).state;

    // p1 hits within tight +-0.05s -> wins 3pt pot and reaches goal!
    exactState = stopwatchServerModule.handleEvent(exactState, "p1", "start_clock", {}, 13_000).state;
    const hitRes = stopwatchServerModule.handleEvent(
      exactState,
      "p1",
      "stop_clock",
      { elapsedMs: 5030 },
      18_030
    );
    expect(hitRes.finished).toBeDefined();
    expect(hitRes.state.scores.p1).toBe(3);

    // Ladder mode (solo test: 1 player climbs 0.5 -> 1.0 -> 2.0)
    const solo = makePlayers(1);
    let ladderState = stopwatchServerModule.initGame(
      solo,
      { ...stopwatchServerModule.defaultSettings, mode: "ladder", tolerance: "normal" },
      1000
    );
    for (const rungMs of [500, 1000, 2000]) {
      ladderState = stopwatchServerModule.handleEvent(ladderState, "p1", "start_clock", {}, 2000).state;
      const stopRes = stopwatchServerModule.handleEvent(
        ladderState,
        "p1",
        "stop_clock",
        { elapsedMs: rungMs },
        2000 + rungMs
      );
      ladderState = stopRes.state;
      if (rungMs === 2000) {
        expect(stopRes.finished).toBeDefined();
        expect(ladderState.rungs.p1).toBe(3);
      } else {
        ladderState = stopwatchServerModule.handleEvent(ladderState, "p1", "next_round", {}, 6000).state;
      }
    }
  });

  it("handles Bullseye scaled rings, Don't Go Over bust/minimum hold, and Knockout tie safety", () => {
    const players = makePlayers(3);
    // Bullseye
    let bullState = stopwatchServerModule.initGame(
      players,
      { ...stopwatchServerModule.defaultSettings, mode: "bullseye", rounds: 1 },
      1000
    );
    bullState = { ...bullState, targetSec: 10.0 };
    for (const [idx, ms] of [10000, 10200, 10700].entries()) {
      const pid = `p${idx + 1}`;
      bullState = stopwatchServerModule.handleEvent(bullState, pid, "start_clock", {}, 2000).state;
      bullState = stopwatchServerModule.handleEvent(
        bullState,
        pid,
        "stop_clock",
        { elapsedMs: ms },
        2000 + ms
      ).state;
    }
    expect(bullState.scores.p1).toBe(3); // dead on
    expect(bullState.scores.p2).toBe(2); // inner 3% = 0.30s
    expect(bullState.scores.p3).toBe(1); // outer 8% = 0.80s

    // Don't Go Over: < 0.2s rejected, exceeding limit busts
    let dgo = stopwatchServerModule.initGame(
      players,
      { ...stopwatchServerModule.defaultSettings, mode: "dont_go_over", rounds: 1 },
      1000
    );
    dgo = { ...dgo, dontGoOverLimitSec: 5.0 };
    dgo = stopwatchServerModule.handleEvent(dgo, "p1", "start_clock", {}, 2000).state;
    const dgoViewRunning = stopwatchServerModule.viewFor(dgo, "p1") as {
      dontGoOverActiveStartedAt: number | null;
      dontGoOverTotalSec: number | null;
    };
    expect(dgoViewRunning.dontGoOverActiveStartedAt).toBe(2000);
    expect(dgoViewRunning.dontGoOverTotalSec).toBeNull();
    const tooFast = stopwatchServerModule.handleEvent(dgo, "p1", "stop_clock", { elapsedMs: 120 }, 2120);
    expect(tooFast.error).toMatch(/0\.20s/);

    // p1 adds 6.0s -> busts! p2 & p3 score +1 each
    dgo = stopwatchServerModule.handleEvent(dgo, "p1", "stop_clock", { elapsedMs: 6000 }, 8000).state;
    expect(dgo.phase).toBe("REVEAL");
    expect(dgo.scores.p1).toBe(0);
    expect(dgo.scores.p2).toBe(1);
    expect(dgo.scores.p3).toBe(1);

    // Knockout: all tied -> nobody eliminated
    let ko = stopwatchServerModule.initGame(
      players,
      { ...stopwatchServerModule.defaultSettings, mode: "knockout" },
      1000
    );
    ko = { ...ko, targetSec: 4.0 };
    for (const p of players) {
      ko = stopwatchServerModule.handleEvent(ko, p.id, "start_clock", {}, 2000).state;
      ko = stopwatchServerModule.handleEvent(ko, p.id, "stop_clock", { elapsedMs: 4200 }, 6200).state;
    }
    expect(ko.aliveIds).toHaveLength(3);
  });

  it("handles Free-form shared table stopwatch and Relay team scoring", () => {
    const players = makePlayers(4);
    // Free-form
    let ff = stopwatchServerModule.initGame(
      players,
      { ...stopwatchServerModule.defaultSettings, mode: "free_form" },
      1000
    );
    expect(ff.phase).toBe("FREE_FORM");
    ff = stopwatchServerModule.handleEvent(ff, "p1", "free_toggle", {}, 2000).state;
    ff = stopwatchServerModule.handleEvent(ff, "p2", "free_toggle", {}, 4500).state;
    expect(ff.freeFormRunning).toBe(false);
    expect(ff.freeFormSegments[0].durationSec).toBe(2.5);
    expect(ff.freeFormSegments[0].nickname).toBe("Player 2");

    // Relay (2 teams: p1+p3 vs p2+p4 targeting 10s)
    let relay = stopwatchServerModule.initGame(
      players,
      { ...stopwatchServerModule.defaultSettings, mode: "relay", relayTargetSec: 10, rounds: 1 },
      1000
    );
    const seq = [
      { id: relay.turnOrder[0], ms: 5000 }, // Team A -> total 10s
      { id: relay.turnOrder[1], ms: 5000 },
      { id: relay.turnOrder[2], ms: 4000 }, // Team B -> total 8s
      { id: relay.turnOrder[3], ms: 4000 },
    ];
    for (const step of seq) {
      relay = stopwatchServerModule.handleEvent(relay, step.id, "start_clock", {}, 2000).state;
      relay = stopwatchServerModule.handleEvent(
        relay,
        step.id,
        "stop_clock",
        { elapsedMs: step.ms },
        2000 + step.ms
      ).state;
    }
    expect(relay.phase).toBe("REVEAL");
    expect(relay.scores.p1).toBe(3);
    expect(relay.scores.p3).toBe(3);
    expect(relay.scores.p2).toBe(0);
  });
});
