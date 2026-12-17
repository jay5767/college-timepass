import { z } from "zod";
import type {
  AwardEntry,
  GameMeta,
  GameRankingEntry,
  GameResultSummary,
} from "@ctp/shared";
import type { ServerGameModule } from "../../core/GameRegistry.js";
import {
  haversineKm,
  loadGeoDatasets,
  normalizeGeoText,
  selectGeoDeck,
} from "./datasets.js";
import type {
  GeoGameState,
  GeoHintKind,
  GeoPlayerSubmission,
  GeoRoundReveal,
  GeoSettings,
  PreparedGeoRound,
} from "./types.js";

const INTRO_DURATION_MS = 1200;
const CLUE_STEP_MS = 6000;
const CLUE_POINTS = [100, 80, 60, 40, 20] as const;

const HINT_COSTS: Record<GeoHintKind, number> = {
  continent: 10,
  climate: 10,
  population: 15,
  neighbors: 15,
};

export const geoSettingsSchema = z.object({
  mode: z.enum(["mixed", "country_clues", "capital", "landmark", "pin"]),
  rounds: z.coerce.number().int().min(5).max(10),
  timePerRound: z.coerce.number().int().min(20).max(60),
  difficulty: z.enum(["easy", "medium", "hard"]),
  allowHints: z.boolean(),
});

const DEFAULT_GEO_SETTINGS: GeoSettings = {
  mode: "mixed",
  rounds: 5,
  timePerRound: 35,
  difficulty: "medium",
  allowHints: true,
};

export const GEO_META: GameMeta = {
  id: "geo-detective",
  name: "Geo Detective",
  description: "Country clues, world capitals, Wikimedia landmarks, and map pins.",
  minPlayers: 1,
  maxPlayers: 12,
  soloAllowed: true,
  implemented: true,
  howToPlay: {
    summary:
      "Master four simultaneous geography challenges on an offline d3-geo Natural Earth world map!",
    steps: [
      "Country Clues: 5 progressive clues reveal hardest-first every 6s (or tap Next Clue privately). Guess earlier for 100 / 80 / 60 / 40 / 20 points!",
      "Capital City & Landmark: Pick the capital of the highlighted country or identify famous Wikimedia landmarks (+25 optional country bonus).",
      "Pin the Location: Pan/zoom the world map and drop your pin near the named place or coordinates — scored out of 1000 via Haversine distance!",
    ],
  },
  defaultSettings: { ...DEFAULT_GEO_SETTINGS },
  settingsSchema: [
    {
      key: "mode",
      label: "Mode",
      type: "select",
      options: [
        { value: "mixed", label: "Mixed (All 4)" },
        { value: "country_clues", label: "Country Clues" },
        { value: "capital", label: "Capital City" },
        { value: "landmark", label: "Landmarks" },
        { value: "pin", label: "Pin the Location" },
      ],
    },
    {
      key: "rounds",
      label: "Rounds",
      type: "number",
      min: 5,
      max: 10,
      step: 5,
    },
    {
      key: "timePerRound",
      label: "Time per Round",
      type: "number",
      min: 20,
      max: 60,
      step: 5,
      unit: "s",
    },
    {
      key: "difficulty",
      label: "Difficulty",
      type: "select",
      options: [
        { value: "easy", label: "Easy" },
        { value: "medium", label: "Medium" },
        { value: "hard", label: "Hard" },
      ],
    },
    {
      key: "allowHints",
      label: "Allow Hints",
      type: "boolean",
      description: "Spend 10–15 pts for Continent, Climate, Population, or Neighbor hints.",
    },
  ],
};

function getHintCost(state: GeoGameState, playerId: string): number {
  const hints = state.hintsUsedByPlayer[playerId] ?? [];
  return hints.reduce((sum, kind) => sum + HINT_COSTS[kind], 0);
}

function getPlayerClueCount(state: GeoGameState, playerId: string, now?: number): number {
  const autoCount =
    now !== undefined
      ? Math.min(5, Math.floor(Math.max(0, now - state.phaseStartedAt) / CLUE_STEP_MS) + 1)
      : state.autoClueCount;
  const manual = state.manualClueIndexByPlayer[playerId] ?? 1;
  return Math.min(5, Math.max(autoCount, manual));
}

function allActiveSubmitted(state: GeoGameState): boolean {
  const active = state.players.filter((p) => p.connected);
  if (active.length === 0) return false;
  return active.every((p) => Boolean(state.submissions[p.id]));
}

function resetGeoRound(state: GeoGameState, nextIdx: number, now: number): GeoGameState {
  return {
    ...state,
    roundIdx: nextIdx,
    phase: "INTRO",
    phaseStartedAt: now,
    phaseDeadline: now + INTRO_DURATION_MS,
    phaseTotalSec: INTRO_DURATION_MS / 1000,
    autoClueCount: 1,
    manualClueIndexByPlayer: {},
    hintsUsedByPlayer: {},
    submissions: {},
    lastReveal: null,
  };
}

function resolveGeoReveal(state: GeoGameState): GeoGameState {
  const round = state.deck[state.roundIdx];
  const playerMap = new Map(state.players.map((p) => [p.id, p]));
  const pointsGained: Record<string, number> = {};
  const pinsByPlayer: GeoRoundReveal["pinsByPlayer"] = {};
  const correctPlayerIds: string[] = [];

  for (const p of state.players) {
    const sub = state.submissions[p.id];
    pointsGained[p.id] = sub?.points ?? 0;
    if (sub?.correct) correctPlayerIds.push(p.id);
    if (round.mode === "pin" && sub?.pinCoords && sub.distanceKm !== null) {
      pinsByPlayer[p.id] = {
        lat: sub.pinCoords.lat,
        lng: sub.pinCoords.lng,
        distanceKm: sub.distanceKm,
        points: sub.points,
        nickname: playerMap.get(p.id)?.nickname ?? "Player",
      };
    }
  }

  const reveal: GeoRoundReveal = {
    mode: round.mode,
    answerLabel: round.mode === "pin" ? round.targetName : round.targetName,
    country: round.targetCountry,
    continent: round.continent,
    lat: round.lat,
    lng: round.lng,
    isoNumeric: round.isoNumeric,
    correctOptionIndex: round.correctOptionIndex,
    imageFile: round.imageFile,
    attribution: round.attribution,
    pointsGained,
    pinsByPlayer,
    correctPlayerIds,
  };

  return {
    ...state,
    phase: "REVEAL",
    phaseDeadline: null,
    phaseTotalSec: 0,
    lastReveal: reveal,
  };
}

function buildGeoSummary(state: GeoGameState): GameResultSummary {
  const sorted = [...state.players].sort((a, b) => {
    const scoreDiff = (state.scores[b.id] ?? 0) - (state.scores[a.id] ?? 0);
    if (scoreDiff !== 0) return scoreDiff;
    return (state.correctCount[b.id] ?? 0) - (state.correctCount[a.id] ?? 0);
  });

  const topScore = state.scores[sorted[0]?.id ?? ""] ?? 0;
  const rankings: GameRankingEntry[] = sorted.map((p, idx) => {
    const score = state.scores[p.id] ?? 0;
    const dists = state.pinDistancesByPlayer[p.id] ?? [];
    const avgKm =
      dists.length > 0
        ? Math.round(dists.reduce((s, d) => s + d, 0) / dists.length)
        : null;
    const isWinner = topScore > 0 ? score === topScore : idx === 0;
    return {
      playerId: p.id,
      nickname: p.nickname,
      score,
      rank: idx + 1,
      isWinner,
      stats:
        avgKm !== null
          ? `${state.correctCount[p.id] ?? 0}/${state.deck.length} hits · ${avgKm} km avg pin`
          : `${state.correctCount[p.id] ?? 0}/${state.deck.length} solved`,
    };
  });

  const awards: AwardEntry[] = [];
  const pinParticipants = state.players.filter(
    (p) => (state.pinDistancesByPlayer[p.id]?.length ?? 0) > 0
  );
  if (pinParticipants.length > 0) {
    const best = [...pinParticipants].sort((a, b) => {
      const avgA =
        state.pinDistancesByPlayer[a.id].reduce((s, d) => s + d, 0) /
        state.pinDistancesByPlayer[a.id].length;
      const avgB =
        state.pinDistancesByPlayer[b.id].reduce((s, d) => s + d, 0) /
        state.pinDistancesByPlayer[b.id].length;
      return avgA - avgB;
    })[0];
    const avgKm = Math.round(
      state.pinDistancesByPlayer[best.id].reduce((s, d) => s + d, 0) /
        state.pinDistancesByPlayer[best.id].length
    );
    awards.push({
      title: "Globetrotter",
      playerId: best.id,
      playerName: best.nickname,
      detail: `Average pin accuracy of ${avgKm} km across ${state.pinDistancesByPlayer[best.id].length} map pin${state.pinDistancesByPlayer[best.id].length === 1 ? "" : "s"}.`,
    });
  } else if (sorted.length > 0 && (state.correctCount[sorted[0].id] ?? 0) > 0) {
    awards.push({
      title: "Globetrotter",
      playerId: sorted[0].id,
      playerName: sorted[0].nickname,
      detail: `Top geographic accuracy with ${state.correctCount[sorted[0].id]} solved rounds.`,
    });
  }

  return {
    gameId: "geo-detective",
    rankings,
    awards,
    summaryNote: `Completed ${state.deck.length}-round Geo Detective.`,
  };
}

function isCountryClueMatch(guess: string, round: PreparedGeoRound): boolean {
  const normGuess = normalizeGeoText(guess);
  if (!normGuess) return false;
  if (normGuess === normalizeGeoText(round.targetCountry)) return true;

  const data = loadGeoDatasets();
  const matchedRec = data.countryClues.find(
    (c) => normalizeGeoText(c.country) === normalizeGeoText(round.targetCountry)
  );
  if (matchedRec) {
    for (const alias of matchedRec.aliases) {
      if (normalizeGeoText(alias) === normGuess) return true;
    }
  }
  return false;
}

export const geoServerModule: ServerGameModule<GeoGameState, GeoSettings> = {
  meta: GEO_META,
  settingsSchema: geoSettingsSchema,
  defaultSettings: DEFAULT_GEO_SETTINGS,

  initGame(players, rawSettings, now) {
    const parsed = geoSettingsSchema.safeParse({
      ...DEFAULT_GEO_SETTINGS,
      ...rawSettings,
    });
    const settings = parsed.success ? parsed.data : { ...DEFAULT_GEO_SETTINGS };
    const deck = selectGeoDeck(settings);
    const { allCountryNames } = loadGeoDatasets();

    const zeroMap: Record<string, number> = {};
    const distMap: Record<string, number[]> = {};
    for (const p of players) {
      zeroMap[p.id] = 0;
      distMap[p.id] = [];
    }

    return {
      players,
      settings,
      deck,
      allCountryNames,
      roundIdx: 0,
      phase: "INTRO",
      phaseStartedAt: now,
      phaseDeadline: now + INTRO_DURATION_MS,
      phaseTotalSec: INTRO_DURATION_MS / 1000,
      autoClueCount: 1,
      manualClueIndexByPlayer: {},
      hintsUsedByPlayer: {},
      submissions: {},
      scores: { ...zeroMap },
      correctCount: { ...zeroMap },
      pinDistancesByPlayer: distMap,
      lastReveal: null,
    };
  },

  onTick(state, now) {
    if (state.phase === "INTRO" && state.phaseDeadline !== null && now >= state.phaseDeadline) {
      const sec = state.settings.timePerRound;
      return {
        state: {
          ...state,
          phase: "PLAY",
          phaseStartedAt: now,
          phaseDeadline: now + sec * 1000,
          phaseTotalSec: sec,
          autoClueCount: 1,
        },
        changed: true,
      };
    }

    if (state.phase === "PLAY") {
      if (state.phaseDeadline !== null && now >= state.phaseDeadline) {
        return {
          state: resolveGeoReveal(state),
          changed: true,
        };
      }
      if (state.deck[state.roundIdx].mode === "country_clues") {
        const nextAuto = Math.min(
          5,
          Math.floor(Math.max(0, now - state.phaseStartedAt) / CLUE_STEP_MS) + 1
        );
        if (nextAuto > state.autoClueCount) {
          return {
            state: { ...state, autoClueCount: nextAuto },
            changed: true,
          };
        }
      }
    }

    return { state, changed: false };
  },

  handleEvent(state, playerId, eventType, payload, now) {
    const player = state.players.find((p) => p.id === playerId);
    if (!player) return { state, changed: false, error: "Spectators cannot act." };

    const round = state.deck[state.roundIdx];

    if (eventType === "use_hint") {
      if (state.phase !== "PLAY") return { state, changed: false };
      if (!state.settings.allowHints) {
        return { state, changed: false, error: "Hints are disabled." };
      }
      if (state.submissions[playerId]) return { state, changed: false };

      const parsed = z
        .object({ kind: z.enum(["continent", "climate", "population", "neighbors"]) })
        .safeParse(payload);
      if (!parsed.success) return { state, changed: false, error: "Invalid hint." };

      const prev = state.hintsUsedByPlayer[playerId] ?? [];
      if (prev.includes(parsed.data.kind)) {
        return { state, changed: false, error: "Hint already revealed." };
      }

      return {
        state: {
          ...state,
          hintsUsedByPlayer: {
            ...state.hintsUsedByPlayer,
            [playerId]: [...prev, parsed.data.kind],
          },
        },
        changed: true,
      };
    }

    if (eventType === "next_clue") {
      if (state.phase !== "PLAY" || round.mode !== "country_clues") {
        return { state, changed: false };
      }
      if (state.submissions[playerId]) return { state, changed: false };
      const currentVisible = getPlayerClueCount(state, playerId, now);
      if (currentVisible >= 5) return { state, changed: false };
      return {
        state: {
          ...state,
          manualClueIndexByPlayer: {
            ...state.manualClueIndexByPlayer,
            [playerId]: currentVisible + 1,
          },
        },
        changed: true,
      };
    }

    if (eventType === "submit_country") {
      if (state.phase !== "PLAY" || round.mode !== "country_clues") {
        return { state, changed: false };
      }
      if (state.submissions[playerId]) return { state, changed: false };

      const parsed = z.object({ country: z.string().trim().min(1).max(80) }).safeParse(payload);
      if (!parsed.success) return { state, changed: false, error: "Select or enter a country." };

      const clueNum = getPlayerClueCount(state, playerId, now);
      const correct = isCountryClueMatch(parsed.data.country, round);
      const hintCost = getHintCost(state, playerId);
      const rawPoints = correct ? CLUE_POINTS[clueNum - 1] : 0;
      const points = correct ? Math.max(10, rawPoints - hintCost) : 0;
      const elapsedMs = Math.max(0, now - state.phaseStartedAt);

      const sub: GeoPlayerSubmission = {
        playerId,
        points,
        correct,
        elapsedMs,
        chosenOptionIndex: null,
        typedAnswer: parsed.data.country,
        bonusCountry: null,
        bonusCountryCorrect: false,
        pinCoords: null,
        distanceKm: null,
      };
      const updated: GeoGameState = {
        ...state,
        submissions: { ...state.submissions, [playerId]: sub },
        scores: { ...state.scores, [playerId]: (state.scores[playerId] ?? 0) + points },
        correctCount: {
          ...state.correctCount,
          [playerId]: (state.correctCount[playerId] ?? 0) + (correct ? 1 : 0),
        },
      };
      if (allActiveSubmitted(updated)) return { state: resolveGeoReveal(updated), changed: true };
      return { state: updated, changed: true };
    }

    if (eventType === "select_option") {
      if (
        state.phase !== "PLAY" ||
        (round.mode !== "capital" && round.mode !== "landmark")
      ) {
        return { state, changed: false };
      }
      if (state.submissions[playerId]) return { state, changed: false };

      const parsed = z
        .object({
          optionIndex: z.number().int().min(0).max(3),
          bonusCountry: z.string().trim().max(80).optional(),
        })
        .safeParse(payload);
      if (!parsed.success) return { state, changed: false, error: "Invalid option." };

      const correct = parsed.data.optionIndex === round.correctOptionIndex;
      const bonusCountry = parsed.data.bonusCountry?.trim() || null;
      const bonusCountryCorrect =
        round.mode === "landmark" &&
        correct &&
        Boolean(bonusCountry) &&
        normalizeGeoText(bonusCountry!) === normalizeGeoText(round.targetCountry);

      const totalMs = state.settings.timePerRound * 1000;
      const elapsedMs = Math.max(0, Math.min(totalMs, now - state.phaseStartedAt));
      const speedBonus = correct ? Math.round(25 * Math.max(0, 1 - elapsedMs / totalMs)) : 0;
      const hintCost = getHintCost(state, playerId);
      const points = correct
        ? Math.max(20, 100 - hintCost) + speedBonus + (bonusCountryCorrect ? 25 : 0)
        : 0;

      const sub: GeoPlayerSubmission = {
        playerId,
        points,
        correct,
        elapsedMs,
        chosenOptionIndex: parsed.data.optionIndex,
        typedAnswer: null,
        bonusCountry,
        bonusCountryCorrect,
        pinCoords: null,
        distanceKm: null,
      };
      const updated: GeoGameState = {
        ...state,
        submissions: { ...state.submissions, [playerId]: sub },
        scores: { ...state.scores, [playerId]: (state.scores[playerId] ?? 0) + points },
        correctCount: {
          ...state.correctCount,
          [playerId]: (state.correctCount[playerId] ?? 0) + (correct ? 1 : 0),
        },
      };
      if (allActiveSubmitted(updated)) return { state: resolveGeoReveal(updated), changed: true };
      return { state: updated, changed: true };
    }

    if (eventType === "submit_pin") {
      if (state.phase !== "PLAY" || round.mode !== "pin") {
        return { state, changed: false };
      }
      if (state.submissions[playerId]) return { state, changed: false };

      const parsed = z
        .object({
          lat: z.number().min(-90).max(90),
          lng: z.number().min(-180).max(180),
        })
        .safeParse(payload);
      if (!parsed.success) return { state, changed: false, error: "Drop a pin on the map first." };

      const distanceKm = Math.round(
        haversineKm(parsed.data.lat, parsed.data.lng, round.lat, round.lng)
      );
      const rawPoints = Math.round(1000 * Math.exp(-distanceKm / 1500));
      const hintCost = getHintCost(state, playerId);
      const points = Math.max(0, rawPoints - hintCost);
      const elapsedMs = Math.max(0, now - state.phaseStartedAt);

      const sub: GeoPlayerSubmission = {
        playerId,
        points,
        correct: distanceKm <= 1500,
        elapsedMs,
        chosenOptionIndex: null,
        typedAnswer: null,
        bonusCountry: null,
        bonusCountryCorrect: false,
        pinCoords: parsed.data,
        distanceKm,
      };

      const prevDists = state.pinDistancesByPlayer[playerId] ?? [];
      const updated: GeoGameState = {
        ...state,
        submissions: { ...state.submissions, [playerId]: sub },
        scores: { ...state.scores, [playerId]: (state.scores[playerId] ?? 0) + points },
        correctCount: {
          ...state.correctCount,
          [playerId]: (state.correctCount[playerId] ?? 0) + (sub.correct ? 1 : 0),
        },
        pinDistancesByPlayer: {
          ...state.pinDistancesByPlayer,
          [playerId]: [...prevDists, distanceKm],
        },
      };
      if (allActiveSubmitted(updated)) return { state: resolveGeoReveal(updated), changed: true };
      return { state: updated, changed: true };
    }

    if (eventType === "skip_round") {
      if (state.phase !== "PLAY") return { state, changed: false };
      if (!player.isHost) return { state, changed: false, error: "Only host can skip." };
      return { state: resolveGeoReveal(state), changed: true };
    }

    if (eventType === "next_round") {
      if (state.phase !== "REVEAL") return { state, changed: false };
      if (!player.isHost) return { state, changed: false, error: "Only host can advance." };

      if (state.roundIdx + 1 >= state.deck.length) {
        return { state, changed: true, finished: buildGeoSummary(state) };
      }
      return { state: resetGeoRound(state, state.roundIdx + 1, now), changed: true };
    }

    return { state, changed: false };
  },

  onPlayerDisconnect(state, playerId) {
    const players = state.players.map((p) =>
      p.id === playerId ? { ...p, connected: false } : p
    );
    const updated = { ...state, players };
    if (updated.phase === "PLAY" && allActiveSubmitted(updated)) {
      return { state: resolveGeoReveal(updated), changed: true };
    }
    return { state: updated, changed: true };
  },

  onPlayerReconnect(state, playerId) {
    const players = state.players.map((p) =>
      p.id === playerId ? { ...p, connected: true } : p
    );
    return { state: { ...state, players }, changed: true };
  },

  viewFor(state, playerId) {
    const round = state.deck[state.roundIdx];
    const isIntro = state.phase === "INTRO";
    const isReveal = state.phase === "REVEAL";
    const visibleClueCount =
      round.mode === "country_clues" && !isIntro
        ? isReveal
          ? 5
          : getPlayerClueCount(state, playerId)
        : 0;

    const usedHints = state.hintsUsedByPlayer[playerId] ?? [];
    const mySub = state.submissions[playerId] ?? null;

    return {
      phase: state.phase,
      roundNumber: state.roundIdx + 1,
      totalRounds: state.deck.length,
      phaseStartedAt: state.phaseStartedAt,
      phaseDeadline: state.phaseDeadline,
      phaseTotalSec: state.phaseTotalSec,
      allowHints: state.settings.allowHints,

      mode: round.mode,
      allCountryNames: state.allCountryNames,

      // Mode-specific safe projections (target answer/lat/lng NEVER sent in Country Clues, Landmark, or Pin!)
      visibleClues:
        round.mode === "country_clues" && round.clues && !isIntro
          ? round.clues.slice(0, visibleClueCount)
          : null,
      visibleClueCount,

      capitalTargetCountry: round.mode === "capital" && !isIntro ? round.targetCountry : null,
      highlightIsoNumeric: round.mode === "capital" && !isIntro ? round.isoNumeric : null,
      highlightCenter:
        round.mode === "capital" && !isIntro ? { lat: round.lat, lng: round.lng } : null,

      options:
        (round.mode === "capital" || round.mode === "landmark") && !isIntro
          ? round.options
          : null,

      landmarkImage: round.mode === "landmark" && !isIntro ? round.imageFile : null,
      landmarkAttribution:
        round.mode === "landmark" && !isIntro
          ? isReveal
            ? round.attribution
            : "Wikimedia Commons — full credit revealed after round"
          : null,

      pinPrompt: round.mode === "pin" && !isIntro ? round.pinPrompt : null,
      pinIsCoordinates: round.mode === "pin" ? round.pinIsCoordinates : false,

      submittedPlayerIds: Object.keys(state.submissions),
      mySubmission: mySub
        ? {
            points: mySub.points,
            correct: mySub.correct,
            chosenOptionIndex: mySub.chosenOptionIndex,
            pinCoords: mySub.pinCoords,
            distanceKm: mySub.distanceKm,
          }
        : null,

      myUsedHints: usedHints,
      myHints: {
        continent: usedHints.includes("continent") ? round.continent : null,
        climate: usedHints.includes("climate") ? round.climate : null,
        population: usedHints.includes("population") ? round.populationRange : null,
        neighbors: usedHints.includes("neighbors") ? round.neighborCount : null,
      },

      scores: state.scores,
      correctCount: state.correctCount,
      reveal: isReveal ? state.lastReveal : null,
    };
  },
};
