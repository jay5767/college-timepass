import { z } from "zod";
import type {
  AwardEntry,
  GameMeta,
  GameRankingEntry,
  GameResultSummary,
  RoomPlayer,
} from "@ctp/shared";
import type { ServerGameModule } from "../../core/GameRegistry.js";
import { applyDotsAction, createInitialDotsState, getActivePlayerId } from "./engine.js";
import type { DotsBoxesSettings, DotsBoxesState } from "./types.js";

export const dotsBoxesSettingsSchema = z.object({
  maxPlayers: z.coerce
    .number()
    .int()
    .min(2)
    .max(8) as z.ZodType<2 | 3 | 4 | 5 | 6 | 7 | 8>,
  boardSize: z.enum(["4x4", "5x5", "6x6", "7x7", "8x8", "9x9"]),
  roomVisibility: z.enum(["private", "public"]),
  startingPlayerMode: z.enum(["random", "host", "order"]),
  allowSpectators: z.boolean(),
  turnTimerSec: z.coerce
    .number()
    .refine((n) => n === 0 || n === 15 || n === 20 || n === 30 || n === 45, {
      message: "Turn timer must be Off (0), 15s, 20s, 30s, or 45s",
    }) as z.ZodType<0 | 15 | 20 | 30 | 45>,
});

const DEFAULT_DOTS_SETTINGS: DotsBoxesSettings = {
  maxPlayers: 4,
  boardSize: "6x6",
  roomVisibility: "private",
  startingPlayerMode: "random",
  allowSpectators: true,
  turnTimerSec: 20,
};

export const DOTS_BOXES_META: GameMeta = {
  id: "dots-and-boxes",
  name: "Dots & Boxes",
  description: "Connect dots, chain box captures for extra turns, and battle 2–8 friends.",
  minPlayers: 2,
  maxPlayers: 8,
  soloAllowed: false,
  implemented: true,
  howToPlay: {
    summary:
      "Draw horizontal or vertical lines between adjacent dots. Complete the 4th side of any box to score it and earn another immediate turn!",
    steps: [
      "Up to 8 players share the same grid, each assigned a unique colour shown on lines, captured boxes, and the live scoreboard.",
      "On your turn, tap any open line segment between dots. Closing 1 or more boxes scores those boxes and keeps the turn on you!",
      "When every box is captured, the highest box count wins (tied top scores share a tie win cleanly).",
    ],
  },
  defaultSettings: { ...DEFAULT_DOTS_SETTINGS },
  settingsSchema: [
    {
      key: "maxPlayers",
      label: "Max Players",
      type: "select",
      options: [
        { value: "2", label: "2 Players" },
        { value: "3", label: "3 Players" },
        { value: "4", label: "4 Players" },
        { value: "5", label: "5 Players" },
        { value: "6", label: "6 Players" },
        { value: "7", label: "7 Players" },
        { value: "8", label: "8 Players" },
      ],
    },
    {
      key: "boardSize",
      label: "Board Size",
      type: "select",
      options: [
        { value: "4x4", label: "4×4 (16 Boxes · Quick 2P)" },
        { value: "5x5", label: "5×5 (25 Boxes · Classic)" },
        { value: "6x6", label: "6×6 (36 Boxes · 3–5P)" },
        { value: "7x7", label: "7×7 (49 Boxes · 4–6P)" },
        { value: "8x8", label: "8×8 (64 Boxes · 5–8P)" },
        { value: "9x9", label: "9×9 (81 Boxes · Mega 8P)" },
      ],
    },
    {
      key: "startingPlayerMode",
      label: "Starting Player",
      type: "select",
      options: [
        { value: "random", label: "Random Player" },
        { value: "host", label: "Host Goes First" },
        { value: "order", label: "Seat Join Order" },
      ],
    },
    {
      key: "turnTimerSec",
      label: "Turn Timer",
      type: "select",
      options: [
        { value: "0", label: "No Timer" },
        { value: "15", label: "15 Seconds" },
        { value: "20", label: "20 Seconds" },
        { value: "30", label: "30 Seconds" },
        { value: "45", label: "45 Seconds" },
      ],
    },
    {
      key: "roomVisibility",
      label: "Room Visibility",
      type: "select",
      options: [
        { value: "private", label: "Private (Code / Link Only)" },
        { value: "public", label: "Public (Listed on Home)" },
      ],
    },
    {
      key: "allowSpectators",
      label: "Allow Spectators",
      type: "boolean",
      description: "Allow late joiners or extra lobby members to watch.",
    },
  ],
};

function buildResults(state: DotsBoxesState): GameResultSummary {
  const ordered = state.playerOrder.map((id) => state.players[id]!);
  const sorted = [...ordered].sort(
    (a, b) => b.score - a.score || b.longestChain - a.longestChain || a.seatIndex - b.seatIndex
  );

  // Assign standard competition ranks (ties share identical rank!)
  const rankings: GameRankingEntry[] = [];
  let prevScore: number | null = null;
  let prevRank = 1;
  sorted.forEach((p, idx) => {
    const rank = prevScore === p.score ? prevRank : idx + 1;
    prevScore = p.score;
    prevRank = rank;
    rankings.push({
      playerId: p.playerId,
      nickname: p.nickname,
      score: p.score,
      rank,
      isWinner: state.winnerIds.includes(p.playerId),
      stats: `${p.score} box${p.score === 1 ? "" : "es"} • Best chain ${p.longestChain}`,
    });
  });

  const awards: AwardEntry[] = [];
  const top = sorted[0];
  if (top) {
    awards.push({
      title: state.isTie ? "Co-Champions" : "Box Master",
      playerId: top.playerId,
      playerName: state.winnerIds.map((id) => state.players[id]!.nickname).join(" & "),
      detail: `${top.score} captured box${top.score === 1 ? "" : "es"}`,
    });
  }

  const chainKing = [...ordered].sort((a, b) => b.longestChain - a.longestChain)[0];
  if (chainKing && chainKing.longestChain > 1) {
    awards.push({
      title: "Chain Architect",
      playerId: chainKing.playerId,
      playerName: chainKing.nickname,
      detail: `${chainKing.longestChain}-box chain streak`,
    });
  }

  const winnerNames = state.winnerIds.map((id) => state.players[id]!.nickname);
  const summaryNote = state.isTie
    ? `Tie between ${winnerNames.join(" & ")} (${sorted[0]?.score ?? 0} boxes each)!`
    : `${winnerNames[0] ?? "Winner"} wins with ${sorted[0]?.score ?? 0} boxes!`;

  return {
    gameId: DOTS_BOXES_META.id,
    rankings,
    awards,
    summaryNote,
  };
}

const DrawLineSchema = z.object({
  orientation: z.enum(["h", "v"]),
  r: z.number().int().min(0).max(12),
  c: z.number().int().min(0).max(12),
});

export const dotsBoxesServerModule: ServerGameModule<DotsBoxesState, DotsBoxesSettings> = {
  meta: DOTS_BOXES_META,
  settingsSchema: dotsBoxesSettingsSchema,
  defaultSettings: DEFAULT_DOTS_SETTINGS,

  initGame(players: RoomPlayer[], settings: DotsBoxesSettings, now: number): DotsBoxesState {
    const host = players.find((p) => p.isHost) ?? players[0]!;
    const participants = players
      .filter((p) => !p.spectator)
      .map((p) => ({
        playerId: p.id,
        nickname: p.nickname,
        initials: p.initials,
        avatarId: p.avatarId,
        isHost: p.isHost,
      }));
    return createInitialDotsState(participants, settings, host.id, now);
  },

  handleEvent(state: DotsBoxesState, playerId: string, eventType: string, payload: unknown, now: number) {
    if (eventType !== "DRAW_LINE") {
      return { state, changed: false, error: "Unknown game action." };
    }
    const parsed = DrawLineSchema.safeParse(payload);
    if (!parsed.success) {
      return { state, changed: false, error: "Invalid line coordinates." };
    }
    const res = applyDotsAction(
      state,
      {
        type: "DRAW_LINE",
        playerId,
        orientation: parsed.data.orientation,
        r: parsed.data.r,
        c: parsed.data.c,
      },
      now
    );
    if (res.error) {
      return { state, changed: false, error: res.error };
    }
    if (res.state.phase === "GAME_OVER") {
      return {
        state: res.state,
        changed: true,
        finished: buildResults(res.state),
      };
    }
    return { state: res.state, changed: true };
  },

  onTick(state: DotsBoxesState, now: number) {
    if (
      state.phase === "PLAYING" &&
      state.turnDeadlineAt !== null &&
      now >= state.turnDeadlineAt
    ) {
      const res = applyDotsAction(state, { type: "TIMEOUT" }, now);
      if (res.state.phase === "GAME_OVER") {
        return {
          state: res.state,
          changed: true,
          finished: buildResults(res.state),
        };
      }
      return { state: res.state, changed: true };
    }
    return { state, changed: false };
  },

  onPlayerDisconnect(state: DotsBoxesState, playerId: string, now: number) {
    if (!state.players[playerId]) return { state, changed: false };
    const res = applyDotsAction(state, { type: "DISCONNECT", playerId }, now);
    return { state: res.state, changed: true };
  },

  onPlayerReconnect(state: DotsBoxesState, playerId: string, now: number) {
    if (!state.players[playerId]) return { state, changed: false };
    const res = applyDotsAction(state, { type: "RECONNECT", playerId }, now);
    return { state: res.state, changed: true };
  },

  viewFor(state: DotsBoxesState) {
    const activeId = getActivePlayerId(state);
    const players = state.playerOrder.map((id) => {
      const p = state.players[id]!;
      return {
        ...p,
        isTurn: state.phase === "PLAYING" && id === activeId,
      };
    });

    return {
      phase: state.phase,
      rows: state.rows,
      cols: state.cols,
      boardSize: state.settings.boardSize,
      turnTimerSec: state.settings.turnTimerSec,
      turnDeadlineAt: state.turnDeadlineAt,
      activePlayerId: activeId,
      totalBoxes: state.totalBoxes,
      capturedTotal: state.capturedTotal,
      totalMoves: state.totalMoves,
      lastMove: state.lastMove,
      hEdges: state.hEdges,
      vEdges: state.vEdges,
      boxes: state.boxes,
      players,
      winnerIds: state.winnerIds,
      isTie: state.isTie,
    };
  },
};
