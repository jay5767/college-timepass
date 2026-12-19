import { z } from "zod";
import type {
  AwardEntry,
  GameMeta,
  GameRankingEntry,
  GameResultSummary,
  RoomPlayer,
} from "@ctp/shared";
import type { ServerGameModule } from "../../core/GameRegistry.js";
import { generateSpotPuzzle } from "./generator.js";
import type {
  FoundDiffPublic,
  SpotDifferenceSecret,
  SpotGameState,
  SpotHintPublic,
  SpotSettings,
} from "./types.js";

const REVEAL_SAFETY_MS = 180_000;

export const spotSettingsSchema = z.object({
  mode: z.enum(["coop", "race"]),
  difficulty: z.enum(["easy", "medium", "hard"]),
  pictureStyle: z.enum(["curated", "photos", "illustrated"]),
  rounds: z.coerce.number().int().min(1).max(5),
  timePerRound: z.coerce.number().int().min(30).max(180),
  hintCount: z.coerce.number().int().min(0).max(4),
});

const DEFAULT_SPOT_SETTINGS: SpotSettings = {
  mode: "coop",
  difficulty: "medium",
  pictureStyle: "photos",
  rounds: 2,
  timePerRound: 90,
  hintCount: 2,
};

export const SPOT_META: GameMeta = {
  id: "spot-the-difference",
  name: "Spot the Difference",
  description: "Find hidden object changes across curated picture & photo puzzles.",
  minPlayers: 1,
  maxPlayers: 12,
  soloAllowed: true,
  implemented: true,
  howToPlay: {
    summary:
      "Compare two side-by-side pictures and tap every subtle visual difference before time runs out.",
    steps: [
      "Play Spot Gallery (50 hand-picked picture & photo puzzles matched to Easy/Medium/Hard), Classic Scenes (5 bespoke scenes), or Procedural Vector scenes.",
      "Co-op Mode shares one board & timer: finding a spot scores +100 (+50 bonus if team clears all), while a wrong click deducts 5 seconds and a hint costs 10 seconds.",
      "Race Mode gives each player their own board: first player to spot each difference claims +100 + up to +30 speed bonus! Wrong clicks cost 25 pts + 2s lockout, and hints cost 25 pts.",
    ],
  },
  defaultSettings: { ...DEFAULT_SPOT_SETTINGS },
  settingsSchema: [
    {
      key: "pictureStyle",
      label: "Pictures",
      type: "select",
      options: [
        { value: "photos", label: "Spot Gallery (50 Picture Puzzles)" },
        { value: "curated", label: "Classic Scenes (5 Hand-Crafted)" },
        { value: "illustrated", label: "Procedural Vector Scenes" },
      ],
    },
    {
      key: "mode",
      label: "Mode",
      type: "select",
      options: [
        { value: "coop", label: "Co-op (Shared Board)" },
        { value: "race", label: "Race (Competitive)" },
      ],
    },
    {
      key: "difficulty",
      label: "Difficulty",
      type: "select",
      options: [
        { value: "easy", label: "Easy (5 changes)" },
        { value: "medium", label: "Medium (7 changes)" },
        { value: "hard", label: "Hard (10 subtle changes)" },
      ],
    },
    {
      key: "rounds",
      label: "Rounds",
      type: "number",
      min: 1,
      max: 5,
      step: 1,
    },
    {
      key: "timePerRound",
      label: "Round Timer",
      type: "number",
      min: 30,
      max: 180,
      step: 15,
      unit: "s",
    },
    {
      key: "hintCount",
      label: "Hints Per Round",
      type: "number",
      min: 0,
      max: 4,
      step: 1,
    },
  ],
};

function toFoundPublic(
  diff: SpotDifferenceSecret,
  playerId: string,
  playerName: string,
  firstClaimed: boolean,
  foundAt: number,
  puzzleWidth: number,
  puzzleHeight: number
): FoundDiffPublic {
  return {
    id: diff.id,
    label: diff.label,
    kind: diff.kind,
    description: diff.description,
    normX: diff.normX,
    normY: diff.normY,
    normRadius: diff.normRadius,
    foundById: playerId,
    foundByName: playerName,
    firstClaimed,
    foundAt,
    hitboxes: diff.hitboxes.map((h) => ({
      normX: h.cx / puzzleWidth,
      normY: h.cy / puzzleHeight,
      normRadius: h.radius / puzzleWidth,
    })),
  };
}

function addFeed(
  state: SpotGameState,
  playerId: string,
  playerName: string,
  message: string,
  kind: "found" | "miss" | "hint" | "claimed",
  now: number
) {
  state.feed.unshift({
    id: `f-${now}-${state.feed.length}`,
    playerId,
    playerName,
    message,
    kind,
    timestamp: now,
  });
  if (state.feed.length > 24) {
    state.feed.length = 24;
  }
}

function buildResults(state: SpotGameState): GameResultSummary {
  const entries = state.playerOrder
    .map((id) => state.players[id])
    .filter((p): p is NonNullable<typeof p> => Boolean(p));

  const sorted = [...entries].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.firstFinds !== a.firstFinds) return b.firstFinds - a.firstFinds;
    return a.wrongClicks - b.wrongClicks;
  });

  const rankings: GameRankingEntry[] = [];
  let currentRank = 1;
  for (let i = 0; i < sorted.length; i++) {
    const p = sorted[i]!;
    if (i > 0) {
      const prev = sorted[i - 1]!;
      if (prev.score !== p.score) {
        currentRank = i + 1;
      }
    }
    rankings.push({
      playerId: p.playerId,
      nickname: p.nickname,
      score: p.score,
      rank: currentRank,
      isWinner: currentRank === 1 && p.score >= 0,
      stats: `${p.firstFinds} spot${p.firstFinds === 1 ? "" : "s"} • ${p.wrongClicks} miss${
        p.wrongClicks === 1 ? "" : "es"
      }`,
    });
  }

  const awards: AwardEntry[] = [];
  const topSpotter = [...entries].sort((a, b) => b.firstFinds - a.firstFinds)[0];
  if (topSpotter && topSpotter.firstFinds > 0) {
    awards.push({
      title: "Eagle Eye",
      playerId: topSpotter.playerId,
      playerName: topSpotter.nickname,
      detail: `${topSpotter.firstFinds} sharp discovery${topSpotter.firstFinds === 1 ? "" : "ies"}`,
    });
  }

  const sharpest = [...entries]
    .filter((p) => p.firstFinds > 0)
    .sort((a, b) => a.wrongClicks - b.wrongClicks || b.firstFinds - a.firstFinds)[0];
  if (sharpest) {
    awards.push({
      title: "Zero Panic",
      playerId: sharpest.playerId,
      playerName: sharpest.nickname,
      detail: `${sharpest.wrongClicks} wrong taps`,
    });
  }

  return {
    gameId: SPOT_META.id,
    rankings,
    awards,
    summaryNote: `${state.settings.mode === "coop" ? "Co-op" : "Race"} • ${
      state.totalRounds
    } scene${state.totalRounds === 1 ? "" : "s"} (${state.settings.difficulty})`,
  };
}

function advanceRound(state: SpotGameState, now: number): SpotGameState {
  const nextRound = state.roundNumber + 1;
  state.seedCounter += 7919;
  const maxSeen =
    state.settings.pictureStyle === "curated"
      ? 5
      : state.settings.pictureStyle === "photos"
      ? 50
      : 9;
  const puzzle = generateSpotPuzzle({
    seed: state.seedCounter,
    difficulty: state.settings.difficulty,
    pictureStyle: state.settings.pictureStyle,
    excludeSceneIds:
      state.usedSceneIds.length < maxSeen ? state.usedSceneIds : [],
  });

  state.roundNumber = nextRound;
  state.usedSceneIds.push(puzzle.sceneId);
  state.puzzle = puzzle;
  state.phase = "PLAY";
  state.phaseStartedAt = now;
  state.phaseEndsAt = now + state.settings.timePerRound * 1000;
  state.coopFound = {};
  state.raceClaimedBy = {};
  state.hintsUsedTeam = 0;
  state.coopHints = [];
  state.penaltySeconds = 0;
  state.feed = [];

  for (const id of state.playerOrder) {
    const p = state.players[id];
    if (p) {
      p.foundIds = [];
      p.hintsUsed = 0;
      p.lockoutUntil = 0;
    }
    state.playerFoundMap[id] = {};
    state.playerHints[id] = [];
  }

  return state;
}

const ClickSchema = z.object({
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
});

export const spotServerModule: ServerGameModule<SpotGameState, SpotSettings> = {
  meta: SPOT_META,
  settingsSchema: spotSettingsSchema,
  defaultSettings: DEFAULT_SPOT_SETTINGS,

  initGame(players: RoomPlayer[], settings: SpotSettings, now: number): SpotGameState {
    const host = players.find((p) => p.isHost) ?? players[0]!;
    const playerStates: SpotGameState["players"] = {};
    const playerOrder: string[] = [];
    const playerFoundMap: Record<string, Record<string, FoundDiffPublic>> = {};
    const playerHints: Record<string, SpotHintPublic[]> = {};

    for (const p of players) {
      if (p.spectator) continue;
      playerOrder.push(p.id);
      playerStates[p.id] = {
        playerId: p.id,
        nickname: p.nickname,
        score: 0,
        foundIds: [],
        firstFinds: 0,
        wrongClicks: 0,
        hintsUsed: 0,
        lockoutUntil: 0,
        connected: p.connected,
      };
      playerFoundMap[p.id] = {};
      playerHints[p.id] = [];
    }

    const seed = (now ^ (players.length * 104729)) >>> 0;
    const puzzle = generateSpotPuzzle({
      seed,
      difficulty: settings.difficulty,
      pictureStyle: settings.pictureStyle,
    });

    return {
      settings,
      hostId: host.id,
      roundNumber: 1,
      totalRounds: settings.rounds,
      phase: "PLAY",
      phaseStartedAt: now,
      phaseEndsAt: now + settings.timePerRound * 1000,
      usedSceneIds: [puzzle.sceneId],
      puzzle,
      coopFound: {},
      raceClaimedBy: {},
      playerFoundMap,
      hintsUsedTeam: 0,
      coopHints: [],
      playerHints,
      penaltySeconds: 0,
      feed: [],
      players: playerStates,
      playerOrder,
      seedCounter: seed,
    };
  },

  handleEvent(
    state: SpotGameState,
    playerId: string,
    eventType: string,
    payload: unknown,
    now: number
  ) {
    if (eventType === "next_round") {
      if (playerId !== state.hostId) {
        return { state, changed: false, error: "Only the host can advance." };
      }
      if (state.phase !== "ROUND_REVEAL") {
        return { state, changed: false, error: "Round still in progress." };
      }
      if (state.roundNumber >= state.totalRounds) {
        return { state, changed: true, finished: buildResults(state) };
      }
      return { state: advanceRound(state, now), changed: true };
    }

    if (eventType === "skip_round") {
      if (playerId !== state.hostId) {
        return { state, changed: false, error: "Only the host can end the round early." };
      }
      if (state.phase !== "PLAY") {
        return { state, changed: false };
      }
      state.phase = "ROUND_REVEAL";
      state.phaseStartedAt = now;
      state.phaseEndsAt = now + REVEAL_SAFETY_MS;
      return { state, changed: true };
    }

    if (state.phase !== "PLAY") {
      return { state, changed: false, error: "Round is currently in reveal." };
    }

    const player = state.players[playerId];
    if (!player) {
      return { state, changed: false, error: "Spectators cannot tap." };
    }

    if (eventType === "use_hint") {
      const usedCount =
        state.settings.mode === "coop" ? state.hintsUsedTeam : player.hintsUsed;
      if (usedCount >= state.settings.hintCount) {
        return { state, changed: false, error: "No hints remaining this round." };
      }

      const foundRecord =
        state.settings.mode === "coop"
          ? state.coopFound
          : state.playerFoundMap[playerId] ?? {};
      const unfound = state.puzzle.differences.filter((d) => !foundRecord[d.id]);
      if (unfound.length === 0) {
        return { state, changed: false, error: "Nothing left to hint!" };
      }

      const target = unfound[0]!;
      // Slight deterministic offset so hint reveals a broad ~14% zone rather than pinpoint center
      const offsetX = ((target.id.charCodeAt(target.id.length - 1) % 3) - 1) * 0.025;
      const offsetY = ((target.label.length % 3) - 1) * 0.025;
      const hint: SpotHintPublic = {
        id: `hint-${target.id}-${now}`,
        normX: Math.max(0.1, Math.min(0.9, target.normX + offsetX)),
        normY: Math.max(0.1, Math.min(0.9, target.normY + offsetY)),
        normRadius: 0.14,
      };

      if (state.settings.mode === "coop") {
        state.hintsUsedTeam += 1;
        state.coopHints.push(hint);
        state.penaltySeconds += 10;
        state.phaseEndsAt = Math.max(now + 1000, state.phaseEndsAt - 10_000);
        addFeed(state, playerId, player.nickname, "used a team hint (-10s)", "hint", now);
      } else {
        player.hintsUsed += 1;
        player.score = Math.max(0, player.score - 25);
        state.playerHints[playerId] = [...(state.playerHints[playerId] ?? []), hint];
        addFeed(state, playerId, player.nickname, "used a hint (-25 pts)", "hint", now);
      }

      return { state, changed: true };
    }

    if (eventType === "click_spot") {
      if (state.settings.mode === "race" && now < player.lockoutUntil) {
        const secs = Math.ceil((player.lockoutUntil - now) / 1000);
        return { state, changed: false, error: `Locked out for ${secs}s` };
      }

      const parsed = ClickSchema.safeParse(payload);
      if (!parsed.success) {
        return { state, changed: false, error: "Invalid tap coordinates." };
      }

      const puzzleWidth = state.puzzle.width;
      const puzzleHeight = state.puzzle.height;
      const px = parsed.data.x * puzzleWidth;
      const py = parsed.data.y * puzzleHeight;

      const foundRecord =
        state.settings.mode === "coop"
          ? state.coopFound
          : (state.playerFoundMap[playerId] ??= {});

      // Find closest unfound difference within any of its expanded hitboxes
      let matchedDiff: SpotDifferenceSecret | null = null;
      let bestDistSq = Infinity;

      for (const diff of state.puzzle.differences) {
        if (foundRecord[diff.id]) continue;
        for (const box of diff.hitboxes) {
          const dx = px - box.cx;
          const dy = py - box.cy;
          const distSq = dx * dx + dy * dy;
          if (distSq <= box.radius * box.radius && distSq < bestDistSq) {
            bestDistSq = distSq;
            matchedDiff = diff;
          }
        }
      }

      if (!matchedDiff) {
        // Ignore harmless re-taps on already-found spots so players aren't unfairly penalized
        for (const diff of state.puzzle.differences) {
          if (!foundRecord[diff.id]) continue;
          for (const box of diff.hitboxes) {
            const dx = px - box.cx;
            const dy = py - box.cy;
            if (dx * dx + dy * dy <= box.radius * box.radius) {
              return { state, changed: false };
            }
          }
        }

        player.wrongClicks += 1;
        if (state.settings.mode === "coop") {
          state.penaltySeconds += 5;
          state.phaseEndsAt = Math.max(now + 500, state.phaseEndsAt - 5000);
          addFeed(state, playerId, player.nickname, "missed (-5s)", "miss", now);
        } else {
          player.score = Math.max(0, player.score - 25);
          player.lockoutUntil = now + 2000;
          addFeed(state, playerId, player.nickname, "missed (-25 pts, 2s freeze)", "miss", now);
        }
        return { state, changed: true };
      }

      if (state.settings.mode === "coop") {
        const publicEntry = toFoundPublic(
          matchedDiff,
          playerId,
          player.nickname,
          true,
          now,
          puzzleWidth,
          puzzleHeight
        );
        state.coopFound[matchedDiff.id] = publicEntry;
        player.foundIds.push(matchedDiff.id);
        player.firstFinds += 1;
        player.score += 100;

        addFeed(
          state,
          playerId,
          player.nickname,
          `spotted ${matchedDiff.label}!`,
          "found",
          now
        );

        if (
          Object.keys(state.coopFound).length >= state.puzzle.differences.length
        ) {
          // Team clear bonus
          for (const id of state.playerOrder) {
            const p = state.players[id];
            if (p) p.score += 50;
          }
          state.phase = "ROUND_REVEAL";
          state.phaseStartedAt = now;
          state.phaseEndsAt = now + REVEAL_SAFETY_MS;
        }
        return { state, changed: true };
      }

      // Race mode
      const alreadyClaimed = state.raceClaimedBy[matchedDiff.id];
      const isFirst = !alreadyClaimed;
      const publicEntry = toFoundPublic(
        matchedDiff,
        alreadyClaimed ? alreadyClaimed.playerId : playerId,
        alreadyClaimed ? alreadyClaimed.nickname : player.nickname,
        isFirst,
        now,
        puzzleWidth,
        puzzleHeight
      );

      foundRecord[matchedDiff.id] = publicEntry;
      player.foundIds.push(matchedDiff.id);

      if (isFirst) {
        state.raceClaimedBy[matchedDiff.id] = {
          playerId,
          nickname: player.nickname,
          at: now,
        };
        const totalWindowMs = Math.max(1000, state.settings.timePerRound * 1000);
        const remainingRatio = Math.max(0, (state.phaseEndsAt - now) / totalWindowMs);
        const speedBonus = Math.round(30 * remainingRatio);
        player.firstFinds += 1;
        player.score += 100 + speedBonus;
        addFeed(
          state,
          playerId,
          player.nickname,
          `claimed a spot first (+${100 + speedBonus})`,
          "claimed",
          now
        );
      } else {
        addFeed(
          state,
          playerId,
          player.nickname,
          `checked off ${Object.keys(foundRecord).length}/${state.puzzle.differences.length}`,
          "found",
          now
        );
      }

      if (Object.keys(foundRecord).length >= state.puzzle.differences.length) {
        state.phase = "ROUND_REVEAL";
        state.phaseStartedAt = now;
        state.phaseEndsAt = now + REVEAL_SAFETY_MS;
      }

      return { state, changed: true };
    }

    return { state, changed: false, error: "Unknown event" };
  },

  onTick(state: SpotGameState, now: number) {
    if (state.phase === "PLAY" && now >= state.phaseEndsAt) {
      state.phase = "ROUND_REVEAL";
      state.phaseStartedAt = now;
      state.phaseEndsAt = now + REVEAL_SAFETY_MS;
      return { state, changed: true };
    }
    return { state, changed: false };
  },

  onPlayerDisconnect(state: SpotGameState, playerId: string) {
    const p = state.players[playerId];
    if (p) {
      p.connected = false;
      return { state, changed: true };
    }
    return { state, changed: false };
  },

  onPlayerReconnect(state: SpotGameState, playerId: string) {
    const p = state.players[playerId];
    if (p) {
      p.connected = true;
      return { state, changed: true };
    }
    return { state, changed: false };
  },

  viewFor(state: SpotGameState, playerId: string) {
    const me = state.players[playerId];
    const isCoop = state.settings.mode === "coop";

    const foundMap = isCoop
      ? state.coopFound
      : state.playerFoundMap[playerId] ?? {};

    const myFound = Object.values(foundMap).sort((a, b) => a.foundAt - b.foundAt);
    const hints = isCoop ? state.coopHints : state.playerHints[playerId] ?? [];
    const hintsUsed = isCoop ? state.hintsUsedTeam : me?.hintsUsed ?? 0;

    // NEVER leak unfound secret hitboxes during PLAY!
    const allDifferences =
      state.phase === "ROUND_REVEAL"
        ? state.puzzle.differences.map((d) => {
            const claim = isCoop
              ? state.coopFound[d.id]
              : state.raceClaimedBy[d.id]
              ? {
                  foundById: state.raceClaimedBy[d.id]!.playerId,
                  foundByName: state.raceClaimedBy[d.id]!.nickname,
                }
              : null;
            return {
              id: d.id,
              label: d.label,
              kind: d.kind,
              description: d.description,
              normX: d.normX,
              normY: d.normY,
              normRadius: d.normRadius,
              foundById: claim?.foundById ?? null,
              foundByName: claim?.foundByName ?? null,
              hitboxes: d.hitboxes.map((h) => ({
                normX: h.cx / state.puzzle.width,
                normY: h.cy / state.puzzle.height,
                normRadius: h.radius / state.puzzle.width,
              })),
            };
          })
        : undefined;

    return {
      mode: state.settings.mode,
      difficulty: state.settings.difficulty,
      pictureStyle: state.settings.pictureStyle,
      phase: state.phase,
      roundNumber: state.roundNumber,
      totalRounds: state.totalRounds,
      phaseStartedAt: state.phaseStartedAt,
      phaseEndsAt: state.phaseEndsAt,
      hostId: state.hostId,
      sceneName: state.puzzle.sceneName,
      attribution: state.puzzle.attribution ?? null,
      imageUrlA: state.puzzle.imageUrlA ?? null,
      imageUrlB: state.puzzle.imageUrlB ?? null,
      width: state.puzzle.width,
      height: state.puzzle.height,
      svgA: state.puzzle.svgA,
      svgB: state.puzzle.svgB,
      totalDifferences: state.puzzle.differences.length,
      foundDifferences: myFound,
      allDifferences,
      hints,
      hintsRemaining: Math.max(0, state.settings.hintCount - hintsUsed),
      penaltySeconds: state.penaltySeconds,
      lockoutUntil: !isCoop && me ? me.lockoutUntil : 0,
      feed: state.feed,
      scoreboard: state.playerOrder
        .map((id) => state.players[id]!)
        .filter(Boolean)
        .map((p) => ({
          playerId: p.playerId,
          nickname: p.nickname,
          score: p.score,
          foundCount: isCoop
            ? Object.keys(state.coopFound).length
            : p.foundIds.length,
          firstFinds: p.firstFinds,
          wrongClicks: p.wrongClicks,
          connected: p.connected,
        }))
        .sort((a, b) => b.score - a.score || b.foundCount - a.foundCount),
    };
  },
};
