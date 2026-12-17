import { describe, expect, it } from "vitest";
import type { RoomPlayer } from "@ctp/shared";
import { geoServerModule } from "./index.js";
import { haversineKm, loadGeoDatasets } from "./datasets.js";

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

describe("Geo Detective server engine", () => {
  it("loads required minimums across clues (>=80), capitals (>=190), landmarks (>=80), and locations (>=120)", () => {
    const data = loadGeoDatasets();
    expect(data.countryClues.length).toBeGreaterThanOrEqual(80);
    expect(data.capitals.length).toBeGreaterThanOrEqual(190);
    expect(data.landmarks.length).toBeGreaterThanOrEqual(80);
    expect(data.locations.length).toBeGreaterThanOrEqual(120);
  });

  it("computes accurate Haversine distances", () => {
    // New Delhi (28.6139, 77.2090) -> Mumbai (19.0760, 72.8777) ~ 1,148 km
    const dist = haversineKm(28.6139, 77.209, 19.076, 72.8777);
    expect(dist).toBeGreaterThan(1100);
    expect(dist).toBeLessThan(1200);
  });

  it("keeps Country Clues next_clue private and awards 100 / 80 / 60 / 40 / 20 by clue number", () => {
    const players = makePlayers(2);
    let state = geoServerModule.initGame(
      players,
      { mode: "country_clues", rounds: 5, timePerRound: 35, difficulty: "easy", allowHints: true },
      1000
    );
    state = geoServerModule.onTick!(state, 3000).state;
    expect(state.phase).toBe("PLAY");

    // Initially clue 1 visible for both
    let v1 = geoServerModule.viewFor(state, "p1") as { visibleClueCount: number; reveal: unknown };
    let v2 = geoServerModule.viewFor(state, "p2") as { visibleClueCount: number };
    expect(v1.visibleClueCount).toBe(1);
    expect(v2.visibleClueCount).toBe(1);
    expect(v1.reveal).toBeNull();

    // p2 manually advances to clue 2 -> p1 stays on clue 1!
    state = geoServerModule.handleEvent(state, "p2", "next_clue", {}, 3200).state;
    v1 = geoServerModule.viewFor(state, "p1") as { visibleClueCount: number; reveal: unknown };
    v2 = geoServerModule.viewFor(state, "p2") as { visibleClueCount: number };
    expect(v1.visibleClueCount).toBe(1);
    expect(v2.visibleClueCount).toBe(2);

    // Target answer redacted in view
    expect((v1 as Record<string, unknown>).targetCountry).toBeUndefined();

    const trueCountry = state.deck[0].targetCountry;
    state = geoServerModule.handleEvent(
      state,
      "p1",
      "submit_country",
      { country: trueCountry },
      3500
    ).state;
    expect(state.scores.p1).toBe(100);

    state = geoServerModule.handleEvent(
      state,
      "p2",
      "submit_country",
      { country: trueCountry },
      3600
    ).state;
    expect(state.scores.p2).toBe(80);
    expect(state.phase).toBe("REVEAL");
  });

  it("scores Pin the Location using Haversine exp decay and awards Globetrotter", () => {
    const players = makePlayers(2);
    let state = geoServerModule.initGame(
      players,
      { mode: "pin", rounds: 5, timePerRound: 35, difficulty: "easy", allowHints: true },
      1000
    );
    state = geoServerModule.onTick!(state, 3000).state;

    // Secret lat/lng redacted during PLAY
    const vPlay = geoServerModule.viewFor(state, "p1") as Record<string, unknown>;
    expect(vPlay.lat).toBeUndefined();
    expect(vPlay.lng).toBeUndefined();

    const targetLat = state.deck[0].lat;
    const targetLng = state.deck[0].lng;

    // p1 drops exact target pin (1000 pts), p2 drops far away
    state = geoServerModule.handleEvent(
      state,
      "p1",
      "submit_pin",
      { lat: targetLat, lng: targetLng },
      4000
    ).state;
    state = geoServerModule.handleEvent(
      state,
      "p2",
      "submit_pin",
      { lat: -targetLat, lng: targetLng > 0 ? targetLng - 120 : targetLng + 120 },
      4500
    ).state;

    expect(state.phase).toBe("REVEAL");
    expect(state.scores.p1).toBe(1000);
    expect(state.scores.p2).toBeLessThan(500);

    // Finish remaining rounds cleanly
    for (let i = 0; i < 4; i++) {
      state = geoServerModule.handleEvent(state, "p1", "next_round", {}, 10000 + i * 5000).state;
      state = geoServerModule.onTick!(state, state.phaseDeadline! + 50).state;
      state = geoServerModule.handleEvent(state, "p1", "skip_round", {}, state.phaseStartedAt + 100).state;
    }
    const endRes = geoServerModule.handleEvent(state, "p1", "next_round", {}, 50000);
    expect(endRes.finished).toBeDefined();
    expect(endRes.finished!.rankings[0].playerId).toBe("p1");
    expect(endRes.finished!.awards.some((a) => a.title === "Globetrotter" && a.playerId === "p1")).toBe(
      true
    );
  });

  it("awards +25 optional country bonus on correct Landmark picks", () => {
    const players = makePlayers(1);
    let state = geoServerModule.initGame(
      players,
      { mode: "landmark", rounds: 5, timePerRound: 35, difficulty: "easy", allowHints: true },
      1000
    );
    state = geoServerModule.onTick!(state, 3000).state;

    const round = state.deck[0];
    const res = geoServerModule.handleEvent(
      state,
      "p1",
      "select_option",
      { optionIndex: round.correctOptionIndex!, bonusCountry: round.targetCountry },
      3000
    );
    // 100 base + 25 max speed + 25 country bonus = 150
    expect(res.state.scores.p1).toBe(150);
  });
});
