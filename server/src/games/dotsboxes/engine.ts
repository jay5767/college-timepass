import {
  DOTS_PLAYER_COLORS,
  type BoardSizeKey,
  type DotsBoxesAction,
  type DotsBoxesPlayerState,
  type DotsBoxesSettings,
  type DotsBoxesState,
} from "./types.js";

export type RngFn = () => number;

export function parseBoardSize(size: BoardSizeKey): { rows: number; cols: number } {
  const [rStr, cStr] = size.split("x");
  const rows = Math.max(4, Math.min(9, Number(rStr) || 6));
  const cols = Math.max(4, Math.min(9, Number(cStr) || 6));
  return { rows, cols };
}

function makeGrid<T>(rows: number, cols: number, fillValue: T): T[][] {
  return Array.from({ length: rows }, () => Array.from({ length: cols }, () => fillValue));
}

export function getActivePlayerId(state: DotsBoxesState): string {
  return state.playerOrder[state.activeTurnIndex]!;
}

function isBoxComplete(
  state: DotsBoxesState,
  br: number,
  bc: number
): boolean {
  if (br < 0 || br >= state.rows || bc < 0 || bc >= state.cols) return false;
  return Boolean(
    state.hEdges[br]?.[bc] &&
      state.hEdges[br + 1]?.[bc] &&
      state.vEdges[br]?.[bc] &&
      state.vEdges[br]?.[bc + 1]
  );
}

function advanceTurnToNextConnected(state: DotsBoxesState, now: number): void {
  const total = state.playerOrder.length;
  for (let offset = 1; offset <= total; offset++) {
    const idx = (state.activeTurnIndex + offset) % total;
    const p = state.players[state.playerOrder[idx]!]!;
    if (p.connected) {
      state.activeTurnIndex = idx;
      break;
    }
  }
  state.turnDeadlineAt =
    state.settings.turnTimerSec > 0 ? now + state.settings.turnTimerSec * 1000 : null;
}

function finalizeWinners(state: DotsBoxesState): void {
  let maxScore = -1;
  for (const id of state.playerOrder) {
    const sc = state.players[id]!.score;
    if (sc > maxScore) maxScore = sc;
  }
  const winners = state.playerOrder.filter((id) => state.players[id]!.score === maxScore);
  state.winnerIds = winners;
  state.isTie = winners.length > 1;
  state.phase = "GAME_OVER";
  state.turnDeadlineAt = null;
}

function listAvailableMoves(
  state: DotsBoxesState
): Array<{ orientation: "h" | "v"; r: number; c: number }> {
  const moves: Array<{ orientation: "h" | "v"; r: number; c: number }> = [];
  for (let r = 0; r <= state.rows; r++) {
    for (let c = 0; c < state.cols; c++) {
      if (!state.hEdges[r]![c]) moves.push({ orientation: "h", r, c });
    }
  }
  for (let r = 0; r < state.rows; r++) {
    for (let c = 0; c <= state.cols; c++) {
      if (!state.vEdges[r]![c]) moves.push({ orientation: "v", r, c });
    }
  }
  return moves;
}

export function createInitialDotsState(
  participants: Array<{
    playerId: string;
    nickname: string;
    initials: string;
    avatarId?: string;
    isHost?: boolean;
  }>,
  settings: DotsBoxesSettings,
  hostId: string,
  now = Date.now(),
  rng: RngFn = Math.random
): DotsBoxesState {
  const { rows, cols } = parseBoardSize(settings.boardSize);
  const capped = participants.slice(0, Math.min(8, Math.max(2, settings.maxPlayers)));

  const playerOrder: string[] = [];
  const players: Record<string, DotsBoxesPlayerState> = {};

  capped.forEach((p, idx) => {
    const color = DOTS_PLAYER_COLORS[idx % DOTS_PLAYER_COLORS.length]!;
    playerOrder.push(p.playerId);
    players[p.playerId] = {
      playerId: p.playerId,
      nickname: p.nickname,
      initials: p.initials,
      avatarId: p.avatarId,
      seatIndex: idx,
      colorHex: color.hex,
      colorName: color.name,
      score: 0,
      currentChain: 0,
      longestChain: 0,
      connected: true,
    };
  });

  let startIdx = 0;
  if (settings.startingPlayerMode === "host") {
    const hIdx = playerOrder.indexOf(hostId);
    startIdx = hIdx >= 0 ? hIdx : 0;
  } else if (settings.startingPlayerMode === "random" && playerOrder.length > 0) {
    startIdx = Math.floor(rng() * playerOrder.length) % playerOrder.length;
  }

  return {
    settings,
    hostId,
    rows,
    cols,
    hEdges: makeGrid<string | null>(rows + 1, cols, null),
    vEdges: makeGrid<string | null>(rows, cols + 1, null),
    boxes: makeGrid<string | null>(rows, cols, null),
    playerOrder,
    players,
    activeTurnIndex: startIdx,
    totalBoxes: rows * cols,
    capturedTotal: 0,
    totalMoves: 0,
    lastMove: null,
    turnDeadlineAt: settings.turnTimerSec > 0 ? now + settings.turnTimerSec * 1000 : null,
    phase: "PLAYING",
    winnerIds: [],
    isTie: false,
  };
}

export function applyDotsAction(
  prevState: DotsBoxesState,
  action: DotsBoxesAction,
  now = Date.now(),
  rng: RngFn = Math.random
): { state: DotsBoxesState; error?: string } {
  const state: DotsBoxesState = structuredClone(prevState);

  if (action.type === "DISCONNECT") {
    const target = state.players[action.playerId];
    if (!target) return { state, error: "Unknown player." };
    target.connected = false;
    // If the disconnected player is currently on turn, pass turn to the next connected player so match never stalls
    if (
      state.phase === "PLAYING" &&
      getActivePlayerId(state) === action.playerId &&
      state.playerOrder.some((id) => id !== action.playerId && state.players[id]!.connected)
    ) {
      target.currentChain = 0;
      advanceTurnToNextConnected(state, now);
    }
    return { state };
  }

  if (action.type === "RECONNECT") {
    const target = state.players[action.playerId];
    if (!target) return { state, error: "Unknown player." };
    target.connected = true;
    return { state };
  }

  if (state.phase === "GAME_OVER") {
    return { state, error: "Game is already over." };
  }

  if (action.type === "TIMEOUT") {
    const activeId = getActivePlayerId(state);
    const activePlayer = state.players[activeId]!;
    if (!activePlayer.connected) {
      activePlayer.currentChain = 0;
      advanceTurnToNextConnected(state, now);
      return { state };
    }
    const available = listAvailableMoves(state);
    if (available.length === 0) {
      finalizeWinners(state);
      return { state };
    }
    const pick = available[Math.floor(rng() * available.length) % available.length]!;
    return applyDotsAction(
      prevState,
      {
        type: "DRAW_LINE",
        playerId: activeId,
        orientation: pick.orientation,
        r: pick.r,
        c: pick.c,
      },
      now,
      rng
    );
  }

  // DRAW_LINE
  const actor = state.players[action.playerId];
  if (!actor) {
    return { state, error: "Spectators and unauthorized players cannot draw lines." };
  }
  if (!actor.connected) {
    return { state, error: "Disconnected players cannot make moves." };
  }
  const activeId = getActivePlayerId(state);
  if (action.playerId !== activeId) {
    return { state, error: "Wait for your turn." };
  }

  const { orientation, r, c } = action;
  if (!Number.isInteger(r) || !Number.isInteger(c)) {
    return { state, error: "Invalid line coordinates." };
  }

  if (orientation === "h") {
    if (r < 0 || r > state.rows || c < 0 || c >= state.cols) {
      return { state, error: "Horizontal edge out of bounds." };
    }
    if (state.hEdges[r]![c] !== null) {
      return { state, error: "Line has already been drawn." };
    }
    state.hEdges[r]![c] = actor.playerId;
  } else {
    if (r < 0 || r >= state.rows || c < 0 || c > state.cols) {
      return { state, error: "Vertical edge out of bounds." };
    }
    if (state.vEdges[r]![c] !== null) {
      return { state, error: "Line has already been drawn." };
    }
    state.vEdges[r]![c] = actor.playerId;
  }

  // Check adjacent boxes for capture
  const candidates: Array<{ r: number; c: number }> =
    orientation === "h"
      ? [
          ...(r > 0 ? [{ r: r - 1, c }] : []),
          ...(r < state.rows ? [{ r, c }] : []),
        ]
      : [
          ...(c > 0 ? [{ r, c: c - 1 }] : []),
          ...(c < state.cols ? [{ r, c }] : []),
        ];

  const capturedNow: Array<{ r: number; c: number }> = [];
  for (const box of candidates) {
    if (state.boxes[box.r]![box.c] === null && isBoxComplete(state, box.r, box.c)) {
      state.boxes[box.r]![box.c] = actor.playerId;
      actor.score += 1;
      state.capturedTotal += 1;
      capturedNow.push(box);
    }
  }

  state.totalMoves += 1;
  state.lastMove = {
    orientation,
    r,
    c,
    playerId: actor.playerId,
    capturedBoxes: capturedNow,
    at: now,
  };

  if (state.capturedTotal >= state.totalBoxes) {
    if (capturedNow.length > 0) {
      actor.currentChain += capturedNow.length;
      if (actor.currentChain > actor.longestChain) {
        actor.longestChain = actor.currentChain;
      }
    }
    finalizeWinners(state);
    return { state };
  }

  if (capturedNow.length > 0) {
    // Classic Dots & Boxes rule: capturing 1+ boxes grants another turn immediately!
    actor.currentChain += capturedNow.length;
    if (actor.currentChain > actor.longestChain) {
      actor.longestChain = actor.currentChain;
    }
    state.turnDeadlineAt =
      state.settings.turnTimerSec > 0 ? now + state.settings.turnTimerSec * 1000 : null;
  } else {
    actor.currentChain = 0;
    advanceTurnToNextConnected(state, now);
  }

  return { state };
}
