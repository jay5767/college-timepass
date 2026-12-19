import {
  BOARD_TILES,
  CARD_BY_ID,
  COLOR_BLOCKS,
  ECONOMY_CONFIG,
  LUCKY_CARDS,
  TOKEN_COLORS,
} from "./config.js";
import type {
  BlockColor,
  BusinessAction,
  BusinessEngineEvent,
  BusinessPlayerState,
  BusinessSettings,
  BusinessState,
} from "./types.js";

export type RngFn = () => number;

function shuffleWithRng<T>(items: readonly T[], rng: RngFn): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j]!, arr[i]!];
  }
  return arr;
}

function cloneState(state: BusinessState): BusinessState {
  return structuredClone(state);
}

function addFeed(
  state: BusinessState,
  events: BusinessEngineEvent[],
  kind: string,
  message: string,
  now: number,
  extra?: Partial<BusinessEngineEvent>
): void {
  state.nextEventSeq += 1;
  state.feed.unshift({ id: `bc-${state.nextEventSeq}`, text: message, at: now });
  if (state.feed.length > 30) state.feed.length = 30;
  events.push({ kind, message, ...extra });
}

export function getActivePlayerId(state: BusinessState): string {
  return state.playerOrder[state.activeTurnIndex]!;
}

export function getActivePlayers(state: BusinessState): BusinessPlayerState[] {
  return state.playerOrder
    .map((id) => state.players[id]!)
    .filter((p) => p && !p.bankrupt);
}

export function playerOwnsFullBlock(
  state: BusinessState,
  playerId: string,
  color: BlockColor
): boolean {
  const indices = COLOR_BLOCKS[color];
  return indices.every((idx) => state.properties[idx]?.ownerId === playerId);
}

export function blockHasAnyBuildings(
  state: BusinessState,
  color: BlockColor
): boolean {
  return COLOR_BLOCKS[color].some((idx) => (state.properties[idx]?.level ?? 0) > 0);
}

export function countOwnedPublics(state: BusinessState, playerId: string): number {
  let count = 0;
  for (const t of BOARD_TILES) {
    if (t.kind === "public" && state.properties[t.index]?.ownerId === playerId) {
      count += 1;
    }
  }
  return count;
}

export function computeTileRent(state: BusinessState, tileIndex: number): number {
  const def = BOARD_TILES[tileIndex];
  const prop = state.properties[tileIndex];
  if (!def || !prop?.ownerId) return 0;

  if (def.kind === "public") {
    const owned = countOwnedPublics(state, prop.ownerId);
    return ECONOMY_CONFIG.publicRentPerOwned * owned;
  }

  if (def.kind === "city" && def.color) {
    const ownsBlock = playerOwnsFullBlock(state, prop.ownerId, def.color);
    if (!ownsBlock) {
      return def.baseRent * ECONOMY_CONFIG.cityRentMultipliers.baseOwned;
    }
    const mult = ECONOMY_CONFIG.cityRentMultipliers.levels[prop.level] ?? 18;
    return def.baseRent * mult;
  }

  return 0;
}

export function calculateNetWorth(state: BusinessState, playerId: string): number {
  const p = state.players[playerId];
  if (!p || p.bankrupt) return 0;
  let total = p.cash;
  for (const t of BOARD_TILES) {
    const prop = state.properties[t.index];
    if (prop?.ownerId === playerId) {
      total += t.price + prop.level * t.housePrice;
    }
  }
  return total;
}

export function canBuildOnTile(
  state: BusinessState,
  playerId: string,
  tileIndex: number
): { ok: true } | { ok: false; reason: string } {
  const p = state.players[playerId];
  const def = BOARD_TILES[tileIndex];
  const prop = state.properties[tileIndex];
  if (!p || p.bankrupt) return { ok: false, reason: "Player is out." };
  if (getActivePlayerId(state) !== playerId) return { ok: false, reason: "Not your turn." };
  if (state.phase !== "ROLL" && state.phase !== "POST_ACTION") {
    return { ok: false, reason: "Finish resolving the current tile first." };
  }
  if (!def || def.kind !== "city" || !def.color || !prop) {
    return { ok: false, reason: "Only cities can have buildings." };
  }
  if (prop.ownerId !== playerId) return { ok: false, reason: "You do not own this city." };
  if (!playerOwnsFullBlock(state, playerId, def.color)) {
    return { ok: false, reason: "Own the full color block first." };
  }
  if (prop.level >= 5) return { ok: false, reason: "Already upgraded to a hotel." };

  const blockLevels = COLOR_BLOCKS[def.color].map((idx) => state.properties[idx]!.level);
  const minLevel = Math.min(...blockLevels);
  if (prop.level > minLevel) {
    return { ok: false, reason: "Must build evenly across the color block." };
  }
  if (p.cash < def.housePrice) {
    return { ok: false, reason: `Need $${def.housePrice} to build.` };
  }
  return { ok: true };
}

export function canSellBuildingOnTile(
  state: BusinessState,
  playerId: string,
  tileIndex: number
): { ok: true } | { ok: false; reason: string } {
  const p = state.players[playerId];
  const def = BOARD_TILES[tileIndex];
  const prop = state.properties[tileIndex];
  if (!p || p.bankrupt) return { ok: false, reason: "Player is out." };
  if (getActivePlayerId(state) !== playerId) return { ok: false, reason: "Not your turn." };
  if (
    state.phase !== "ROLL" &&
    state.phase !== "POST_ACTION" &&
    state.phase !== "NEGATIVE_CASH"
  ) {
    return { ok: false, reason: "Finish resolving the current tile first." };
  }
  if (!def || def.kind !== "city" || !def.color || !prop) {
    return { ok: false, reason: "No buildings possible here." };
  }
  if (prop.ownerId !== playerId) return { ok: false, reason: "You do not own this city." };
  if (prop.level <= 0) return { ok: false, reason: "No buildings on this city." };

  const blockLevels = COLOR_BLOCKS[def.color].map((idx) => state.properties[idx]!.level);
  const maxLevel = Math.max(...blockLevels);
  if (prop.level < maxLevel) {
    return { ok: false, reason: "Must sell buildings evenly (highest level first)." };
  }
  return { ok: true };
}

export function canSellPropertyTile(
  state: BusinessState,
  playerId: string,
  tileIndex: number
): { ok: true } | { ok: false; reason: string } {
  const p = state.players[playerId];
  const def = BOARD_TILES[tileIndex];
  const prop = state.properties[tileIndex];
  if (!p || p.bankrupt) return { ok: false, reason: "Player is out." };
  if (getActivePlayerId(state) !== playerId) return { ok: false, reason: "Not your turn." };
  if (
    state.phase !== "ROLL" &&
    state.phase !== "POST_ACTION" &&
    state.phase !== "NEGATIVE_CASH"
  ) {
    return { ok: false, reason: "Cannot sell during tile resolution." };
  }
  if (!def || !prop || prop.ownerId !== playerId) {
    return { ok: false, reason: "You do not own this property." };
  }
  if (def.kind === "city" && def.color && blockHasAnyBuildings(state, def.color)) {
    return { ok: false, reason: "Sell all buildings in this color block first." };
  }
  return { ok: true };
}

export function isTradableProperty(
  state: BusinessState,
  playerId: string,
  tileIndex: number
): boolean {
  const def = BOARD_TILES[tileIndex];
  const prop = state.properties[tileIndex];
  if (!def || !prop || prop.ownerId !== playerId) return false;
  if (def.kind === "city" && def.color && blockHasAnyBuildings(state, def.color)) {
    return false;
  }
  return true;
}

export function listTradableProperties(state: BusinessState, playerId: string): number[] {
  return BOARD_TILES.map((t) => t.index).filter((idx) =>
    isTradableProperty(state, playerId, idx)
  );
}

function drawTopCardId(state: BusinessState, rng: RngFn): string {
  if (state.deck.length === 0) {
    state.deck = shuffleWithRng(state.discardPile, rng);
    state.discardPile = [];
  }
  return state.deck.shift()!;
}

function forfeitOrBankruptPlayer(
  state: BusinessState,
  playerId: string,
  events: BusinessEngineEvent[],
  now: number,
  reasonLabel: string
): void {
  const p = state.players[playerId];
  if (!p || p.bankrupt) return;

  p.bankrupt = true;
  for (const prop of Object.values(state.properties)) {
    if (prop.ownerId === playerId) {
      prop.ownerId = null;
      prop.level = 0;
    }
  }
  // Return any held Get Out of Jail Free cards to discard pile
  for (const cid of p.jailCardIds) {
    delete state.heldJailCards[cid];
    state.discardPile.push(cid);
  }
  p.jailCardIds = [];

  addFeed(state, events, "BANKRUPT", `${p.nickname} ${reasonLabel}`, now, { playerId });
}

function checkBankruptcyAndWin(
  state: BusinessState,
  events: BusinessEngineEvent[],
  now: number
): boolean {
  if (state.phase === "GAME_OVER") return true;

  for (const id of state.playerOrder) {
    const p = state.players[id]!;
    if (p.bankrupt) continue;
    const nw = calculateNetWorth(state, id);
    if (nw <= 0 || p.cash < ECONOMY_CONFIG.minCashBeforeBankruptcy) {
      forfeitOrBankruptPlayer(state, id, events, now, "went bankrupt!");
    }
  }

  const alive = getActivePlayers(state);
  if (alive.length <= 1) {
    state.phase = "GAME_OVER";
    state.winnerId = alive[0]?.playerId ?? null;
    state.endReason = alive[0] ? "Last player standing" : "All players bankrupt";
    return true;
  }

  // First player to hit netWorthGoal wins immediately
  for (const id of state.playerOrder) {
    const p = state.players[id]!;
    if (p.bankrupt) continue;
    if (calculateNetWorth(state, id) >= state.settings.netWorthGoal) {
      state.phase = "GAME_OVER";
      state.winnerId = id;
      state.endReason = `Reached $${state.settings.netWorthGoal.toLocaleString()} net worth goal`;
      addFeed(
        state,
        events,
        "GAME_OVER",
        `${p.nickname} reached the $${state.settings.netWorthGoal.toLocaleString()} goal and won!`,
        now,
        { playerId: id }
      );
      return true;
    }
  }
  return false;
}

function applyBankDelta(
  state: BusinessState,
  playerId: string,
  delta: number
): void {
  const p = state.players[playerId]!;
  p.cash += delta;
  state.bankNetIssued += delta;
}

function sendPlayerToJail(
  state: BusinessState,
  player: BusinessPlayerState,
  events: BusinessEngineEvent[],
  now: number
): void {
  player.position = ECONOMY_CONFIG.jailTileIndex;
  player.jailTurnsLeft = ECONOMY_CONFIG.jailMaxTurns;
  state.bonusRollPending = false;
  addFeed(
    state,
    events,
    "JAILED",
    `${player.nickname} was jailed for 3 turns (no salary).`,
    now,
    { playerId: player.playerId, tileIndex: ECONOMY_CONFIG.jailTileIndex }
  );
  advanceToNextPlayer(state, events, now);
}

function advanceToNextPlayer(
  state: BusinessState,
  events: BusinessEngineEvent[],
  now: number
): void {
  if (state.phase === "GAME_OVER") return;

  const total = state.playerOrder.length;
  let nextIdx = state.activeTurnIndex;
  let wrappedRound = false;

  for (let step = 0; step < total; step++) {
    nextIdx = (nextIdx + 1) % total;
    if (nextIdx === 0) wrappedRound = true;
    const candidate = state.players[state.playerOrder[nextIdx]!]!;
    if (!candidate.bankrupt) break;
  }

  if (wrappedRound) {
    if (state.settings.maxRounds > 0 && state.roundNumber >= state.settings.maxRounds) {
      const alive = getActivePlayers(state).sort(
        (a, b) =>
          calculateNetWorth(state, b.playerId) - calculateNetWorth(state, a.playerId) ||
          b.cash - a.cash
      );
      state.phase = "GAME_OVER";
      state.winnerId = alive[0]?.playerId ?? null;
      state.endReason = "Max rounds reached";
      addFeed(
        state,
        events,
        "GAME_OVER",
        `Max rounds completed — ${alive[0]?.nickname ?? "Leader"} wins with highest net worth!`,
        now,
        { playerId: state.winnerId ?? undefined }
      );
      return;
    }
    state.roundNumber += 1;
  }

  state.activeTurnIndex = nextIdx;
  state.bonusRollPending = false;
  state.pendingBuyTile = null;
  state.pendingCard = null;
  state.auction = null;

  const nextPlayer = state.players[getActivePlayerId(state)]!;
  state.phaseDeadlineAt = now + state.settings.turnTimerSec * 1000;

  if (nextPlayer.cash < 0) {
    state.phase = "NEGATIVE_CASH";
  } else if (nextPlayer.jailTurnsLeft > 0) {
    state.phase = "JAIL_DECISION";
  } else {
    state.phase = "ROLL";
  }
}

function enterPostActionOrEnd(
  state: BusinessState,
  player: BusinessPlayerState,
  events: BusinessEngineEvent[],
  now: number
): void {
  checkBankruptcyAndWin(state, events, now);
  if (state.phase === "GAME_OVER") return;

  if (player.bankrupt) {
    advanceToNextPlayer(state, events, now);
    return;
  }

  if (player.cash < 0) {
    state.phase = "NEGATIVE_CASH";
    state.phaseDeadlineAt = now + state.settings.turnTimerSec * 1000;
    return;
  }

  if (state.bonusRollPending) {
    state.phase = "ROLL";
    state.phaseDeadlineAt = now + state.settings.turnTimerSec * 1000;
    return;
  }

  advanceToNextPlayer(state, events, now);
}

function resolveLandedTile(
  state: BusinessState,
  player: BusinessPlayerState,
  events: BusinessEngineEvent[],
  now: number,
  rng: RngFn,
  rentMultiplier = 1
): void {
  const tile = BOARD_TILES[player.position]!;

  if (tile.kind === "start") {
    enterPostActionOrEnd(state, player, events, now);
    return;
  }

  if (tile.kind === "jail") {
    sendPlayerToJail(state, player, events, now);
    return;
  }

  if (tile.kind === "chance") {
    const cardId = drawTopCardId(state, rng);
    const card = CARD_BY_ID[cardId]!;
    state.pendingCard = {
      cardId,
      drawerId: player.playerId,
      deck: card.deck,
      text: card.text,
    };
    state.phase = "CARD_POPUP";
    state.phaseDeadlineAt = now + state.settings.turnTimerSec * 1000;
    addFeed(
      state,
      events,
      "CARD_DRAWN",
      `${player.nickname} drew ${card.deck}: "${card.text}"`,
      now,
      { playerId: player.playerId, tileIndex: tile.index }
    );
    return;
  }

  if (tile.kind === "auction") {
    const myTradable = listTradableProperties(state, player.playerId);
    const othersTradable = getActivePlayers(state).some(
      (p) => p.playerId !== player.playerId && listTradableProperties(state, p.playerId).length > 0
    );
    if (myTradable.length === 0 || !othersTradable) {
      addFeed(
        state,
        events,
        "AUCTION_SKIPPED",
        `${player.nickname} landed on Auction — no tradable properties.`,
        now,
        { playerId: player.playerId, tileIndex: tile.index }
      );
      enterPostActionOrEnd(state, player, events, now);
      return;
    }

    state.auction = {
      initiatorId: player.playerId,
      offeredTileIndex: null,
      proposals: [],
      offerDeadlineAt: null,
    };
    state.phase = "AUCTION_SELECT";
    state.phaseDeadlineAt = now + state.settings.turnTimerSec * 1000;
    return;
  }

  // City or Public property
  const prop = state.properties[tile.index]!;
  if (!prop.ownerId) {
    if (player.cash >= tile.price) {
      state.pendingBuyTile = tile.index;
      state.phase = "BUY_PROMPT";
      state.phaseDeadlineAt = now + state.settings.turnTimerSec * 1000;
    } else {
      addFeed(
        state,
        events,
        "CANT_AFFORD",
        `${player.nickname} landed on ${tile.name} ($${tile.price}) but only has $${player.cash}.`,
        now,
        { playerId: player.playerId, tileIndex: tile.index }
      );
      enterPostActionOrEnd(state, player, events, now);
    }
    return;
  }

  if (prop.ownerId === player.playerId) {
    enterPostActionOrEnd(state, player, events, now);
    return;
  }

  // Pay rent to owner (even if owner is in jail!)
  const owner = state.players[prop.ownerId]!;
  const rent = computeTileRent(state, tile.index) * rentMultiplier;
  player.cash -= rent;
  owner.cash += rent;

  addFeed(
    state,
    events,
    "RENT_PAID",
    `${player.nickname} paid $${rent} rent to ${owner.nickname} for ${tile.name}.`,
    now,
    { playerId: player.playerId, tileIndex: tile.index }
  );

  enterPostActionOrEnd(state, player, events, now);
}

function resolveCardEffect(
  state: BusinessState,
  player: BusinessPlayerState,
  cardId: string,
  events: BusinessEngineEvent[],
  now: number,
  rng: RngFn
): void {
  const card = CARD_BY_ID[cardId]!;
  const eff = card.effect;

  if (eff.kind === "get_out_of_jail") {
    player.jailCardIds.push(cardId);
    state.heldJailCards[cardId] = player.playerId;
    enterPostActionOrEnd(state, player, events, now);
    return;
  }

  state.discardPile.push(cardId);

  switch (eff.kind) {
    case "cash": {
      applyBankDelta(state, player.playerId, eff.delta);
      enterPostActionOrEnd(state, player, events, now);
      return;
    }
    case "pay_each_player": {
      const others = getActivePlayers(state).filter((p) => p.playerId !== player.playerId);
      for (const other of others) {
        player.cash -= eff.amount;
        other.cash += eff.amount;
      }
      enterPostActionOrEnd(state, player, events, now);
      return;
    }
    case "collect_each_player": {
      const others = getActivePlayers(state).filter((p) => p.playerId !== player.playerId);
      for (const other of others) {
        other.cash -= eff.amount;
        player.cash += eff.amount;
      }
      enterPostActionOrEnd(state, player, events, now);
      return;
    }
    case "repairs": {
      let houses = 0;
      let hotels = 0;
      for (const prop of Object.values(state.properties)) {
        if (prop.ownerId === player.playerId) {
          if (prop.level === 5) hotels += 1;
          else houses += prop.level;
        }
      }
      const bill = houses * eff.perHouse + hotels * eff.perHotel;
      if (bill > 0) {
        applyBankDelta(state, player.playerId, -bill);
        addFeed(
          state,
          events,
          "REPAIRS",
          `${player.nickname} paid $${bill} in repairs (${houses}h, ${hotels} hotel).`,
          now,
          { playerId: player.playerId }
        );
      }
      enterPostActionOrEnd(state, player, events, now);
      return;
    }
    case "go_to_jail": {
      sendPlayerToJail(state, player, events, now);
      return;
    }
    case "move_to": {
      const oldPos = player.position;
      const target = eff.tileIndex;
      const passedOrLandedStart =
        eff.forceSalary || (eff.allowSalary && (target < oldPos || target === 0));
      player.position = target;
      if (passedOrLandedStart && !(target === 0 && oldPos === 0 && !eff.forceSalary)) {
        applyBankDelta(state, player.playerId, ECONOMY_CONFIG.startSalary);
        addFeed(state, events, "SALARY", `${player.nickname} collected +$200 Start salary.`, now, {
          playerId: player.playerId,
        });
      }
      checkBankruptcyAndWin(state, events, now);
      if (state.phase === "GAME_OVER") return;
      resolveLandedTile(state, player, events, now, rng);
      return;
    }
    case "move_nearest": {
      const oldPos = player.position;
      let bestTarget = eff.targets[0]!;
      let bestDist = Infinity;
      for (const t of eff.targets) {
        const d = (t - oldPos + ECONOMY_CONFIG.boardLength) % ECONOMY_CONFIG.boardLength;
        const stepDist = d === 0 ? ECONOMY_CONFIG.boardLength : d;
        if (stepDist < bestDist) {
          bestDist = stepDist;
          bestTarget = t;
        }
      }
      player.position = bestTarget;
      if (bestTarget < oldPos) {
        applyBankDelta(state, player.playerId, ECONOMY_CONFIG.startSalary);
        addFeed(state, events, "SALARY", `${player.nickname} collected +$200 Start salary.`, now, {
          playerId: player.playerId,
        });
      }
      checkBankruptcyAndWin(state, events, now);
      if (state.phase === "GAME_OVER") return;
      resolveLandedTile(state, player, events, now, rng, eff.multiplier);
      return;
    }
    case "move_back": {
      const newPos =
        (player.position - eff.steps + ECONOMY_CONFIG.boardLength) %
        ECONOMY_CONFIG.boardLength;
      player.position = newPos;
      // Moving backward NEVER pays salary
      resolveLandedTile(state, player, events, now, rng);
      return;
    }
  }
}

export function createInitialBusinessState(
  participants: Array<{ playerId: string; nickname: string; isBot?: boolean; avatarId?: string }>,
  settings: BusinessSettings,
  hostId: string,
  now = Date.now(),
  rng: RngFn = Math.random
): BusinessState {
  const ordered = shuffleWithRng(participants, rng);
  const players: Record<string, BusinessPlayerState> = {};
  const playerOrder: string[] = [];
  let initialCashSum = 0;

  ordered.forEach((p, idx) => {
    playerOrder.push(p.playerId);
    const comp = ECONOMY_CONFIG.seatCompensation[idx] ?? 150;
    const cash = ECONOMY_CONFIG.startingCashBase + comp;
    initialCashSum += cash;
    players[p.playerId] = {
      playerId: p.playerId,
      nickname: p.nickname,
      isBot: Boolean(p.isBot),
      avatarId: p.avatarId,
      tokenColor: TOKEN_COLORS[idx % TOKEN_COLORS.length]!,
      position: 0,
      cash,
      jailTurnsLeft: 0,
      jailCardIds: [],
      bankrupt: false,
      forfeited: false,
      consecutiveTimeouts: 0,
      connected: true,
    };
  });

  const properties: Record<number, BusinessState["properties"][number]> = {};
  for (const t of BOARD_TILES) {
    properties[t.index] = { tileIndex: t.index, ownerId: null, level: 0 };
  }

  return {
    settings,
    hostId,
    phase: "ROLL",
    playerOrder,
    activeTurnIndex: 0,
    roundNumber: 1,
    startedAt: now,
    phaseDeadlineAt: now + settings.turnTimerSec * 1000,
    bonusRollPending: false,
    players,
    properties,
    deck: shuffleWithRng(
      LUCKY_CARDS.map((c) => c.id),
      rng
    ),
    discardPile: [],
    heldJailCards: {},
    pendingBuyTile: null,
    pendingCard: null,
    auction: null,
    lastRoll: null,
    winnerId: null,
    endReason: null,
    feed: [{ id: "bc-0", text: "Match started! Roll the die to move.", at: now }],
    bankNetIssued: initialCashSum,
    nextEventSeq: 1,
  };
}

/** Pure authoritative rules engine: applyAction(state, action) -> { state, events }. */
export function applyAction(
  prevState: BusinessState,
  action: BusinessAction,
  now = Date.now(),
  rng: RngFn = Math.random
): { state: BusinessState; events: BusinessEngineEvent[]; error?: string } {
  const state = cloneState(prevState);
  const events: BusinessEngineEvent[] = [];

  if (state.phase === "GAME_OVER") {
    return { state, events, error: "Game is already over." };
  }

  const activeId = getActivePlayerId(state);

  if (action.type === "TIMEOUT") {
    if (state.phase === "AUCTION_BID" && state.auction) {
      // Auction offer window expired -> cancel without penalty to active player
      addFeed(state, events, "AUCTION_EXPIRED", "Auction offer window ended with no trade.", now);
      enterPostActionOrEnd(state, state.players[activeId]!, events, now);
      return { state, events };
    }

    const activePlayer = state.players[activeId]!;
    activePlayer.consecutiveTimeouts += 1;
    if (activePlayer.consecutiveTimeouts >= ECONOMY_CONFIG.consecutiveTimeoutsToForfeit) {
      forfeitOrBankruptPlayer(state, activeId, events, now, "forfeited after 3 timeouts.");
      if (!checkBankruptcyAndWin(state, events, now)) {
        advanceToNextPlayer(state, events, now);
      }
      return { state, events };
    }

    // Auto-resolve current pending phase
    if (state.phase === "JAIL_DECISION") {
      return applyAction(prevState, { type: "WAIT_JAIL", playerId: activeId }, now, rng);
    }
    if (state.phase === "ROLL") {
      return applyAction(prevState, { type: "ROLL", playerId: activeId }, now, rng);
    }
    if (state.phase === "BUY_PROMPT") {
      return applyAction(prevState, { type: "SKIP_BUY", playerId: activeId }, now, rng);
    }
    if (state.phase === "CARD_POPUP") {
      return applyAction(prevState, { type: "ACK_CARD", playerId: activeId }, now, rng);
    }
    if (state.phase === "AUCTION_SELECT") {
      return applyAction(prevState, { type: "AUCTION_CANCEL", playerId: activeId }, now, rng);
    }
    if (state.phase === "NEGATIVE_CASH") {
      forfeitOrBankruptPlayer(
        state,
        activeId,
        events,
        now,
        "timed out unable to cover negative cash."
      );
      if (!checkBankruptcyAndWin(state, events, now)) {
        advanceToNextPlayer(state, events, now);
      }
      return { state, events };
    }
    return applyAction(prevState, { type: "END_TURN", playerId: activeId }, now, rng);
  }

  const actor = state.players[action.playerId];
  if (!actor || actor.bankrupt) {
    return { state, events, error: "Inactive or bankrupt player." };
  }

  // Only non-active players may send AUCTION_BID during AUCTION_BID phase
  if (action.type === "AUCTION_BID") {
    if (state.phase !== "AUCTION_BID" || !state.auction) {
      return { state, events, error: "No active auction bidding." };
    }
    if (action.playerId === state.auction.initiatorId) {
      return { state, events, error: "Initiator cannot bid on own auction." };
    }
    if (!isTradableProperty(state, action.playerId, action.tileIndex)) {
      return { state, events, error: "Property cannot be traded while block has buildings." };
    }
    const existing = state.auction.proposals.findIndex((p) => p.bidderId === action.playerId);
    if (existing >= 0) {
      state.auction.proposals[existing] = {
        bidderId: action.playerId,
        tileIndex: action.tileIndex,
      };
    } else {
      state.auction.proposals.push({
        bidderId: action.playerId,
        tileIndex: action.tileIndex,
      });
    }
    const tileName = BOARD_TILES[action.tileIndex]!.name;
    addFeed(
      state,
      events,
      "AUCTION_BID",
      `${actor.nickname} proposed ${tileName} for trade.`,
      now,
      { playerId: action.playerId, tileIndex: action.tileIndex }
    );
    return { state, events };
  }

  // All other actions belong to the active turn player
  if (action.playerId !== activeId) {
    return { state, events, error: "Wait for your turn." };
  }

  // Any manual action resets consecutive timeout streak
  actor.consecutiveTimeouts = 0;

  if (actor.cash < 0 && action.type !== "SELL_BUILDING" && action.type !== "SELL_PROPERTY") {
    return {
      state,
      events,
      error: "Cash is negative — sell buildings or properties to get back to $0+.",
    };
  }

  switch (action.type) {
    case "PAY_JAIL": {
      if (state.phase !== "JAIL_DECISION") {
        return { state, events, error: "Not in jail decision." };
      }
      if (actor.cash < ECONOMY_CONFIG.jailBailCost) {
        return { state, events, error: `Need $${ECONOMY_CONFIG.jailBailCost} to pay bail.` };
      }
      applyBankDelta(state, actor.playerId, -ECONOMY_CONFIG.jailBailCost);
      actor.jailTurnsLeft = 0;
      state.phase = "ROLL";
      state.phaseDeadlineAt = now + state.settings.turnTimerSec * 1000;
      addFeed(state, events, "JAIL_BAIL", `${actor.nickname} paid $150 bail and is free!`, now, {
        playerId: actor.playerId,
      });
      checkBankruptcyAndWin(state, events, now);
      return { state, events };
    }

    case "USE_JAIL_CARD": {
      if (state.phase !== "JAIL_DECISION") {
        return { state, events, error: "Not in jail decision." };
      }
      const cid = actor.jailCardIds.shift();
      if (!cid) {
        return { state, events, error: "No Get Out of Jail Free card held." };
      }
      delete state.heldJailCards[cid];
      state.discardPile.push(cid);
      actor.jailTurnsLeft = 0;
      state.phase = "ROLL";
      state.phaseDeadlineAt = now + state.settings.turnTimerSec * 1000;
      addFeed(
        state,
        events,
        "JAIL_CARD_USED",
        `${actor.nickname} used a Get Out of Jail Free card!`,
        now,
        { playerId: actor.playerId }
      );
      return { state, events };
    }

    case "WAIT_JAIL": {
      if (state.phase !== "JAIL_DECISION") {
        return { state, events, error: "Not in jail decision." };
      }
      actor.jailTurnsLeft = Math.max(0, actor.jailTurnsLeft - 1);
      addFeed(
        state,
        events,
        "JAIL_WAIT",
        `${actor.nickname} skipped turn in Jail (${actor.jailTurnsLeft} left).`,
        now,
        { playerId: actor.playerId }
      );
      advanceToNextPlayer(state, events, now);
      return { state, events };
    }

    case "ROLL": {
      if (
        state.phase !== "ROLL" &&
        !(state.phase === "POST_ACTION" && state.bonusRollPending)
      ) {
        return { state, events, error: "Cannot roll right now." };
      }
      const roll = Math.floor(rng() * 6) + 1;
      const oldPos = actor.position;
      const newPos = (oldPos + roll) % ECONOMY_CONFIG.boardLength;
      const passedStart = oldPos + roll >= ECONOMY_CONFIG.boardLength;

      actor.position = newPos;
      state.bonusRollPending = roll === 6;
      state.lastRoll = {
        value: roll,
        rolledById: actor.playerId,
        fromPos: oldPos,
        toPos: newPos,
        at: now,
      };

      addFeed(
        state,
        events,
        "ROLLED",
        `${actor.nickname} rolled a ${roll} → ${BOARD_TILES[newPos]!.name}${
          roll === 6 ? " (Bonus Roll!)" : ""
        }`,
        now,
        { playerId: actor.playerId, tileIndex: newPos }
      );

      if (passedStart && newPos !== ECONOMY_CONFIG.jailTileIndex) {
        applyBankDelta(state, actor.playerId, ECONOMY_CONFIG.startSalary);
        addFeed(state, events, "SALARY", `${actor.nickname} collected +$200 Start salary.`, now, {
          playerId: actor.playerId,
        });
        if (checkBankruptcyAndWin(state, events, now)) return { state, events };
      }

      resolveLandedTile(state, actor, events, now, rng);
      return { state, events };
    }

    case "BUY": {
      if (state.phase !== "BUY_PROMPT" || state.pendingBuyTile === null) {
        return { state, events, error: "Nothing to buy." };
      }
      const tile = BOARD_TILES[state.pendingBuyTile]!;
      const prop = state.properties[tile.index]!;
      if (prop.ownerId) {
        state.pendingBuyTile = null;
        enterPostActionOrEnd(state, actor, events, now);
        return { state, events, error: "Already owned." };
      }
      if (actor.cash < tile.price) {
        return { state, events, error: "Not enough cash." };
      }
      applyBankDelta(state, actor.playerId, -tile.price);
      prop.ownerId = actor.playerId;
      prop.level = 0;
      state.pendingBuyTile = null;
      addFeed(
        state,
        events,
        "BOUGHT",
        `${actor.nickname} bought ${tile.name} for $${tile.price}.`,
        now,
        { playerId: actor.playerId, tileIndex: tile.index }
      );
      enterPostActionOrEnd(state, actor, events, now);
      return { state, events };
    }

    case "SKIP_BUY": {
      if (state.phase !== "BUY_PROMPT" || state.pendingBuyTile === null) {
        return { state, events, error: "Nothing to skip." };
      }
      const tile = BOARD_TILES[state.pendingBuyTile]!;
      state.pendingBuyTile = null;
      addFeed(state, events, "SKIPPED_BUY", `${actor.nickname} passed on ${tile.name}.`, now, {
        playerId: actor.playerId,
        tileIndex: tile.index,
      });
      enterPostActionOrEnd(state, actor, events, now);
      return { state, events };
    }

    case "ACK_CARD": {
      if (state.phase !== "CARD_POPUP" || !state.pendingCard) {
        return { state, events, error: "No Lucky Card to acknowledge." };
      }
      const cardId = state.pendingCard.cardId;
      state.pendingCard = null;
      resolveCardEffect(state, actor, cardId, events, now, rng);
      return { state, events };
    }

    case "BUILD": {
      const check = canBuildOnTile(state, actor.playerId, action.tileIndex);
      if (!check.ok) return { state, events, error: check.reason };
      const tile = BOARD_TILES[action.tileIndex]!;
      const prop = state.properties[action.tileIndex]!;
      applyBankDelta(state, actor.playerId, -tile.housePrice);
      prop.level += 1;
      const builtLabel = prop.level === 5 ? "a Hotel" : `House #${prop.level}`;
      addFeed(
        state,
        events,
        "BUILT",
        `${actor.nickname} built ${builtLabel} on ${tile.name} (-$${tile.housePrice}).`,
        now,
        { playerId: actor.playerId, tileIndex: tile.index }
      );
      checkBankruptcyAndWin(state, events, now);
      return { state, events };
    }

    case "SELL_BUILDING": {
      const check = canSellBuildingOnTile(state, actor.playerId, action.tileIndex);
      if (!check.ok) return { state, events, error: check.reason };
      const tile = BOARD_TILES[action.tileIndex]!;
      const prop = state.properties[action.tileIndex]!;
      const refund = Math.round(tile.housePrice * ECONOMY_CONFIG.buildingSellRefundRatio);
      const wasHotel = prop.level === 5;
      prop.level -= 1;
      applyBankDelta(state, actor.playerId, refund);
      addFeed(
        state,
        events,
        "SOLD_BUILDING",
        `${actor.nickname} sold ${wasHotel ? "Hotel" : "House"} on ${tile.name} (+$${refund}).`,
        now,
        { playerId: actor.playerId, tileIndex: tile.index }
      );
      if (state.phase === "NEGATIVE_CASH" && actor.cash >= 0) {
        if (state.bonusRollPending) {
          state.phase = "ROLL";
          state.phaseDeadlineAt = now + state.settings.turnTimerSec * 1000;
        } else {
          advanceToNextPlayer(state, events, now);
        }
      }
      checkBankruptcyAndWin(state, events, now);
      return { state, events };
    }

    case "SELL_PROPERTY": {
      const check = canSellPropertyTile(state, actor.playerId, action.tileIndex);
      if (!check.ok) return { state, events, error: check.reason };
      const tile = BOARD_TILES[action.tileIndex]!;
      const prop = state.properties[action.tileIndex]!;
      const refund = Math.round(tile.price * ECONOMY_CONFIG.sellRefundRatio);
      prop.ownerId = null;
      prop.level = 0;
      applyBankDelta(state, actor.playerId, refund);
      addFeed(
        state,
        events,
        "SOLD_PROPERTY",
        `${actor.nickname} sold ${tile.name} to bank (+$${refund}).`,
        now,
        { playerId: actor.playerId, tileIndex: tile.index }
      );
      if (state.phase === "NEGATIVE_CASH" && actor.cash >= 0) {
        if (state.bonusRollPending) {
          state.phase = "ROLL";
          state.phaseDeadlineAt = now + state.settings.turnTimerSec * 1000;
        } else {
          advanceToNextPlayer(state, events, now);
        }
      }
      checkBankruptcyAndWin(state, events, now);
      return { state, events };
    }

    case "AUCTION_OFFER": {
      if (state.phase !== "AUCTION_SELECT" || !state.auction) {
        return { state, events, error: "Not selecting auction offer." };
      }
      if (!isTradableProperty(state, actor.playerId, action.tileIndex)) {
        return { state, events, error: "Selected property is not tradable." };
      }
      state.auction.offeredTileIndex = action.tileIndex;
      state.auction.offerDeadlineAt = now + ECONOMY_CONFIG.auctionOfferWindowMs;
      state.phase = "AUCTION_BID";
      state.phaseDeadlineAt = state.auction.offerDeadlineAt;
      addFeed(
        state,
        events,
        "AUCTION_OFFERED",
        `${actor.nickname} offered ${BOARD_TILES[action.tileIndex]!.name} for trade (15s window)!`,
        now,
        { playerId: actor.playerId, tileIndex: action.tileIndex }
      );
      return { state, events };
    }

    case "AUCTION_ACCEPT": {
      if (
        state.phase !== "AUCTION_BID" ||
        !state.auction ||
        state.auction.offeredTileIndex === null
      ) {
        return { state, events, error: "No active auction trade to accept." };
      }
      const proposal = state.auction.proposals.find((p) => p.bidderId === action.bidderId);
      if (!proposal) {
        return { state, events, error: "Proposal not found." };
      }
      const offeredIdx = state.auction.offeredTileIndex;
      const bidIdx = proposal.tileIndex;
      if (
        !isTradableProperty(state, actor.playerId, offeredIdx) ||
        !isTradableProperty(state, proposal.bidderId, bidIdx)
      ) {
        return { state, events, error: "Trade invalid due to building rules." };
      }

      const partner = state.players[proposal.bidderId]!;
      state.properties[offeredIdx]!.ownerId = partner.playerId;
      state.properties[bidIdx]!.ownerId = actor.playerId;

      applyBankDelta(state, actor.playerId, ECONOMY_CONFIG.auctionTradeBonus);
      applyBankDelta(state, partner.playerId, ECONOMY_CONFIG.auctionTradeBonus);

      addFeed(
        state,
        events,
        "AUCTION_TRADED",
        `${actor.nickname} traded ${BOARD_TILES[offeredIdx]!.name} ↔ ${
          BOARD_TILES[bidIdx]!.name
        } with ${partner.nickname} (+$100 bonus each)!`,
        now,
        { playerId: actor.playerId }
      );

      state.auction = null;
      enterPostActionOrEnd(state, actor, events, now);
      return { state, events };
    }

    case "AUCTION_CANCEL": {
      if (state.phase !== "AUCTION_SELECT" && state.phase !== "AUCTION_BID") {
        return { state, events, error: "No active auction." };
      }
      state.auction = null;
      addFeed(state, events, "AUCTION_CANCELED", `${actor.nickname} canceled the auction.`, now, {
        playerId: actor.playerId,
      });
      enterPostActionOrEnd(state, actor, events, now);
      return { state, events };
    }

    case "END_TURN": {
      if (state.phase !== "POST_ACTION") {
        return { state, events, error: "Resolve current step before ending turn." };
      }
      if (state.bonusRollPending) {
        // If player rolled a 6, clicking END_TURN only works if they choose to roll or let's allow END_TURN to roll OR stay consistent?
        // Actually prompt says: "A roll of 6 repeats the roll." So from POST_ACTION with bonusRollPending, client calls ROLL directly; if END_TURN is called while bonusRollPending, stay safe and transition to ROLL!
        state.phase = "ROLL";
        state.phaseDeadlineAt = now + state.settings.turnTimerSec * 1000;
        return { state, events };
      }
      advanceToNextPlayer(state, events, now);
      return { state, events };
    }

    default:
      return { state, events, error: "Unsupported action." };
  }
}
