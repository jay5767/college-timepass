import {
  BOARD_TILES,
  CARD_BY_ID,
  COLOR_BLOCKS,
  ECONOMY_CONFIG,
  INDIAN_BANKROLL_TILES,
  INDIAN_CARD_BY_ID,
  INDIAN_LUCKY_CARDS,
  LUCKY_CARDS,
  TOKEN_COLORS,
} from "./config.js";
import {
  MONOPOLY_CHANCE_CARDS,
  MONOPOLY_CHEST_CARDS,
  MONOPOLY_COLOR_BLOCKS,
  MONOPOLY_ECONOMY,
  MONOPOLY_TILES,
} from "./monopolyConfig.js";
import type {
  BlockColor,
  BusinessAction,
  BusinessEngineEvent,
  BusinessPlayerState,
  BusinessSettings,
  BusinessState,
  CardDeckKind,
  LuckyCardDef,
  RulesMode,
  TileDef,
} from "./types.js";

const MONOPOLY_CARD_BY_ID: Record<string, LuckyCardDef> = Object.fromEntries(
  [...MONOPOLY_CHANCE_CARDS, ...MONOPOLY_CHEST_CARDS].map((c) => [c.id, c])
);

export function getRulesMode(settings: BusinessSettings): RulesMode {
  if (settings.rulesMode === "monopoly") return "monopoly";
  if (settings.rulesMode === "bankroll_in") return "bankroll_in";
  return "bankroll";
}

export function isInrMode(state: Pick<BusinessState, "rulesMode">): boolean {
  return state.rulesMode === "monopoly" || state.rulesMode === "bankroll_in";
}

export function getBoardTiles(state: Pick<BusinessState, "rulesMode">): readonly TileDef[] {
  if (state.rulesMode === "monopoly") return MONOPOLY_TILES;
  if (state.rulesMode === "bankroll_in") return INDIAN_BANKROLL_TILES;
  return BOARD_TILES;
}

export function getColorBlocks(
  state: Pick<BusinessState, "rulesMode">
): Partial<Record<BlockColor, readonly number[]>> {
  return state.rulesMode === "monopoly" ? MONOPOLY_COLOR_BLOCKS : COLOR_BLOCKS;
}

function getCardDef(state: Pick<BusinessState, "rulesMode">, cardId: string): LuckyCardDef {
  if (state.rulesMode === "monopoly") {
    return MONOPOLY_CARD_BY_ID[cardId] ?? CARD_BY_ID[cardId]!;
  }
  if (state.rulesMode === "bankroll_in") {
    return INDIAN_CARD_BY_ID[cardId] ?? CARD_BY_ID[cardId]!;
  }
  return CARD_BY_ID[cardId] ?? INDIAN_CARD_BY_ID[cardId] ?? MONOPOLY_CARD_BY_ID[cardId]!;
}

function getBailCost(state: Pick<BusinessState, "rulesMode">): number {
  return state.rulesMode === "monopoly"
    ? MONOPOLY_ECONOMY.jailBailCost
    : ECONOMY_CONFIG.jailBailCost;
}

function getJailTileIndex(state: Pick<BusinessState, "rulesMode">): number {
  return state.rulesMode === "monopoly"
    ? MONOPOLY_ECONOMY.jailTileIndex
    : ECONOMY_CONFIG.jailTileIndex;
}

function getBuildingSellRefundRatio(state: Pick<BusinessState, "rulesMode">): number {
  return state.rulesMode === "monopoly"
    ? MONOPOLY_ECONOMY.sellBuildingRefundRate
    : ECONOMY_CONFIG.buildingSellRefundRatio;
}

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
  const indices = getColorBlocks(state)[color] ?? [];
  return indices.length > 0 && indices.every((idx) => state.properties[idx]?.ownerId === playerId);
}

export function blockHasAnyBuildings(
  state: BusinessState,
  color: BlockColor
): boolean {
  const indices = getColorBlocks(state)[color] ?? [];
  return indices.some((idx) => (state.properties[idx]?.level ?? 0) > 0);
}

export function blockHasMortgaged(
  state: BusinessState,
  color: BlockColor
): boolean {
  const indices = getColorBlocks(state)[color] ?? [];
  return indices.some((idx) => Boolean(state.properties[idx]?.mortgaged));
}

export function countOwnedPublics(
  state: BusinessState,
  playerId: string,
  publicKind?: "transport" | "utility"
): number {
  let count = 0;
  for (const t of getBoardTiles(state)) {
    if (
      t.kind === "public" &&
      (!publicKind || t.publicKind === publicKind) &&
      state.properties[t.index]?.ownerId === playerId
    ) {
      count += 1;
    }
  }
  return count;
}

export function computeTileRent(
  state: BusinessState,
  tileIndex: number,
  diceRollTotal?: number
): number {
  const def = getBoardTiles(state)[tileIndex];
  const prop = state.properties[tileIndex];
  if (!def || !prop?.ownerId || prop.mortgaged) return 0;

  if (state.rulesMode === "monopoly") {
    if (def.kind === "public") {
      if (def.publicKind === "utility") {
        const owned = countOwnedPublics(state, prop.ownerId, "utility");
        const dice = diceRollTotal ?? state.lastRoll?.value ?? 7;
        const mult = owned >= 2 ? MONOPOLY_ECONOMY.utilityMultipliers[1] : MONOPOLY_ECONOMY.utilityMultipliers[0];
        return dice * mult;
      }
      const ownedStations = countOwnedPublics(state, prop.ownerId, "transport");
      return MONOPOLY_ECONOMY.stationBaseRent * Math.pow(2, Math.max(0, ownedStations - 1));
    }

    if (def.kind === "city" && def.color) {
      const ownsBlock = playerOwnsFullBlock(state, prop.ownerId, def.color);
      const rents = def.rents;
      if (rents) {
        if (prop.level === 0) {
          return ownsBlock && !blockHasMortgaged(state, def.color) ? rents[0] * 2 : rents[0];
        }
        return rents[prop.level] ?? rents[5];
      }
    }
    return 0;
  }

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
  for (const t of getBoardTiles(state)) {
    const prop = state.properties[t.index];
    if (prop?.ownerId === playerId) {
      const propVal = prop.mortgaged ? Math.round(t.price * 0.5) : t.price;
      total += propVal + prop.level * t.housePrice;
    }
  }
  return total;
}

export function calculateLiquidationPotential(state: BusinessState, playerId: string): number {
  const p = state.players[playerId];
  if (!p || p.bankrupt) return 0;
  let recoverable = 0;
  const bldgRatio = getBuildingSellRefundRatio(state);
  for (const t of getBoardTiles(state)) {
    const prop = state.properties[t.index];
    if (prop?.ownerId !== playerId) continue;
    if (prop.level > 0) {
      recoverable += prop.level * Math.round(t.housePrice * bldgRatio);
    }
    if (!prop.mortgaged) {
      recoverable +=
        state.rulesMode === "monopoly"
          ? Math.round(t.price * MONOPOLY_ECONOMY.mortgageValueRate)
          : Math.round(t.price * ECONOMY_CONFIG.sellRefundRatio);
    }
  }
  return p.cash + recoverable;
}

export function canBuildOnTile(
  state: BusinessState,
  playerId: string,
  tileIndex: number
): { ok: true } | { ok: false; reason: string } {
  const p = state.players[playerId];
  const def = getBoardTiles(state)[tileIndex];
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
  if (state.rulesMode === "monopoly" && blockHasMortgaged(state, def.color)) {
    return { ok: false, reason: "Unmortgage all properties in this color group first." };
  }
  if (prop.level >= 5) return { ok: false, reason: "Already upgraded to a hotel." };

  const blockIndices = getColorBlocks(state)[def.color] ?? [];
  const blockLevels = blockIndices.map((idx) => state.properties[idx]!.level);
  const minLevel = Math.min(...blockLevels);
  if (prop.level > minLevel) {
    return { ok: false, reason: "Must build evenly across the color block." };
  }
  if (state.rulesMode === "monopoly") {
    if (prop.level < 4 && (state.housesRemaining ?? MONOPOLY_ECONOMY.totalHousesSupply) < 1) {
      return { ok: false, reason: "No houses left in the bank (32 max)." };
    }
    if (prop.level === 4 && (state.hotelsRemaining ?? MONOPOLY_ECONOMY.totalHotelsSupply) < 1) {
      return { ok: false, reason: "No hotels left in the bank (12 max)." };
    }
  }
  const sym = isInrMode(state) ? "₹" : "$";
  if (p.cash < def.housePrice) {
    return { ok: false, reason: `Need ${sym}${def.housePrice} to build.` };
  }
  return { ok: true };
}

export function canSellBuildingOnTile(
  state: BusinessState,
  playerId: string,
  tileIndex: number
): { ok: true } | { ok: false; reason: string } {
  const p = state.players[playerId];
  const def = getBoardTiles(state)[tileIndex];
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

  const blockIndices = getColorBlocks(state)[def.color] ?? [];
  const blockLevels = blockIndices.map((idx) => state.properties[idx]!.level);
  const maxLevel = Math.max(...blockLevels);
  if (prop.level < maxLevel) {
    return { ok: false, reason: "Must sell buildings evenly (highest level first)." };
  }
  if (
    state.rulesMode === "monopoly" &&
    prop.level === 5 &&
    (state.housesRemaining ?? MONOPOLY_ECONOMY.totalHousesSupply) < 4
  ) {
    return { ok: false, reason: "Bank needs 4 houses available to downgrade a hotel." };
  }
  return { ok: true };
}

export function canSellPropertyTile(
  state: BusinessState,
  playerId: string,
  tileIndex: number
): { ok: true } | { ok: false; reason: string } {
  const p = state.players[playerId];
  const def = getBoardTiles(state)[tileIndex];
  const prop = state.properties[tileIndex];
  if (!p || p.bankrupt) return { ok: false, reason: "Player is out." };
  if (getActivePlayerId(state) !== playerId) return { ok: false, reason: "Not your turn." };
  if (state.rulesMode === "monopoly") {
    return { ok: false, reason: "Use Mortgage instead in Classic Monopoly mode." };
  }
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

export function getMortgageValue(tilePrice: number): number {
  return Math.round(tilePrice * MONOPOLY_ECONOMY.mortgageValueRate);
}

export function getUnmortgageCost(tilePrice: number): number {
  const m = getMortgageValue(tilePrice);
  return Math.ceil(m * (1 + MONOPOLY_ECONOMY.unmortgageInterestRate));
}

export function canMortgageTile(
  state: BusinessState,
  playerId: string,
  tileIndex: number
): { ok: true } | { ok: false; reason: string } {
  if (state.rulesMode !== "monopoly") {
    return { ok: false, reason: "Mortgaging is only available in Monopoly mode." };
  }
  const p = state.players[playerId];
  const def = getBoardTiles(state)[tileIndex];
  const prop = state.properties[tileIndex];
  if (!p || p.bankrupt) return { ok: false, reason: "Player is out." };
  if (getActivePlayerId(state) !== playerId) return { ok: false, reason: "Not your turn." };
  if (
    state.phase !== "ROLL" &&
    state.phase !== "POST_ACTION" &&
    state.phase !== "NEGATIVE_CASH"
  ) {
    return { ok: false, reason: "Cannot mortgage during tile resolution." };
  }
  if (!def || !prop || prop.ownerId !== playerId) {
    return { ok: false, reason: "You do not own this property." };
  }
  if (prop.mortgaged) return { ok: false, reason: "Property is already mortgaged." };
  if (def.kind === "city" && def.color && blockHasAnyBuildings(state, def.color)) {
    return { ok: false, reason: "Sell all buildings in this color group before mortgaging." };
  }
  return { ok: true };
}

export function canUnmortgageTile(
  state: BusinessState,
  playerId: string,
  tileIndex: number
): { ok: true } | { ok: false; reason: string } {
  if (state.rulesMode !== "monopoly") {
    return { ok: false, reason: "Unmortgaging is only available in Monopoly mode." };
  }
  const p = state.players[playerId];
  const def = getBoardTiles(state)[tileIndex];
  const prop = state.properties[tileIndex];
  if (!p || p.bankrupt) return { ok: false, reason: "Player is out." };
  if (getActivePlayerId(state) !== playerId) return { ok: false, reason: "Not your turn." };
  if (state.phase !== "ROLL" && state.phase !== "POST_ACTION") {
    return { ok: false, reason: "Finish resolving the current tile first." };
  }
  if (!def || !prop || prop.ownerId !== playerId) {
    return { ok: false, reason: "You do not own this property." };
  }
  if (!prop.mortgaged) return { ok: false, reason: "Property is not mortgaged." };
  const cost = getUnmortgageCost(def.price);
  if (p.cash < cost) {
    return { ok: false, reason: `Need $${cost} to lift mortgage.` };
  }
  return { ok: true };
}

export function isTradableProperty(
  state: BusinessState,
  playerId: string,
  tileIndex: number
): boolean {
  const def = getBoardTiles(state)[tileIndex];
  const prop = state.properties[tileIndex];
  if (!def || !prop || prop.ownerId !== playerId) return false;
  if (def.kind === "city" && def.color && blockHasAnyBuildings(state, def.color)) {
    return false;
  }
  return true;
}

export function listTradableProperties(state: BusinessState, playerId: string): number[] {
  return getBoardTiles(state)
    .map((t) => t.index)
    .filter((idx) => isTradableProperty(state, playerId, idx));
}

function drawTopCardId(
  state: BusinessState,
  rng: RngFn,
  deckKind?: CardDeckKind
): string {
  if (state.rulesMode === "monopoly") {
    if (deckKind === "Community Chest") {
      if (!state.chestDeck || state.chestDeck.length === 0) {
        state.chestDeck = shuffleWithRng(state.chestDiscard ?? [], rng);
        state.chestDiscard = [];
      }
      return state.chestDeck.shift()!;
    }
    if (!state.chanceDeck || state.chanceDeck.length === 0) {
      state.chanceDeck = shuffleWithRng(state.chanceDiscard ?? [], rng);
      state.chanceDiscard = [];
    }
    return state.chanceDeck.shift()!;
  }

  if (state.deck.length === 0) {
    state.deck = shuffleWithRng(state.discardPile, rng);
    state.discardPile = [];
  }
  return state.deck.shift()!;
}

function returnCardToDiscard(state: BusinessState, cardId: string): void {
  if (state.rulesMode === "monopoly") {
    const def = getCardDef(state, cardId);
    if (def.deck === "Community Chest") {
      state.chestDiscard = state.chestDiscard ?? [];
      state.chestDiscard.push(cardId);
    } else {
      state.chanceDiscard = state.chanceDiscard ?? [];
      state.chanceDiscard.push(cardId);
    }
    return;
  }
  state.discardPile.push(cardId);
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
      if (state.rulesMode === "monopoly" && prop.level > 0) {
        if (prop.level === 5) {
          state.hotelsRemaining =
            (state.hotelsRemaining ?? MONOPOLY_ECONOMY.totalHotelsSupply) + 1;
        } else {
          state.housesRemaining =
            (state.housesRemaining ?? MONOPOLY_ECONOMY.totalHousesSupply) + prop.level;
        }
      }
      prop.ownerId = null;
      prop.level = 0;
      prop.mortgaged = false;
    }
  }
  // Return any held Get Out of Jail Free cards to discard pile
  for (const cid of p.jailCardIds) {
    delete state.heldJailCards[cid];
    returnCardToDiscard(state, cid);
  }
  p.jailCardIds = [];

  if (state.auction) {
    if (state.auction.initiatorId === playerId) {
      state.auction = null;
    } else {
      state.auction.proposals = state.auction.proposals.filter(
        (pr) => pr.bidderId !== playerId
      );
      if (state.auction.passedBidderIds) {
        state.auction.passedBidderIds = state.auction.passedBidderIds.filter(
          (id) => id !== playerId
        );
      }
      if (state.auction.selectedBidderId === playerId) {
        state.auction.selectedBidderId = null;
      }
    }
  }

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
    if (state.rulesMode === "monopoly") {
      const potential = calculateLiquidationPotential(state, id);
      if (potential < 0 || p.cash < MONOPOLY_ECONOMY.maxNegativeCashFloor) {
        forfeitOrBankruptPlayer(state, id, events, now, "went bankrupt!");
      }
    } else {
      const nw = calculateNetWorth(state, id);
      if (nw <= 0 || p.cash < ECONOMY_CONFIG.minCashBeforeBankruptcy) {
        forfeitOrBankruptPlayer(state, id, events, now, "went bankrupt!");
      }
    }
  }

  const alive = getActivePlayers(state);
  if (alive.length <= 1) {
    state.phase = "GAME_OVER";
    state.winnerId = alive[0]?.playerId ?? null;
    state.endReason = alive[0] ? "Last player standing" : "All players bankrupt";
    return true;
  }

  // First player to hit netWorthGoal wins immediately (when goal > 0)
  if (state.settings.netWorthGoal > 0) {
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
  const jailIdx = getJailTileIndex(state);
  player.position = jailIdx;
  player.jailTurnsLeft = ECONOMY_CONFIG.jailMaxTurns;
  state.bonusRollPending = false;
  state.consecutiveDoubles = 0;
  addFeed(
    state,
    events,
    "JAILED",
    `${player.nickname} was sent to Jail (no GO salary).`,
    now,
    { playerId: player.playerId, tileIndex: jailIdx }
  );
  advanceToNextPlayer(state, events, now);
}

function advanceToNextPlayer(
  state: BusinessState,
  events: BusinessEngineEvent[],
  now: number,
  autoSkipDepth = 0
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
  state.consecutiveDoubles = 0;
  state.pendingBuyTile = null;
  state.pendingCard = null;
  state.auction = null;
  state.cashAuction = null;

  const nextPlayer = state.players[getActivePlayerId(state)]!;
  state.phaseDeadlineAt = now + state.settings.turnTimerSec * 1000;

  if (nextPlayer.cash < 0) {
    state.phase = "NEGATIVE_CASH";
  } else if (nextPlayer.jailTurnsLeft > 0) {
    const bailCost = getBailCost(state);
    if (
      state.rulesMode !== "monopoly" &&
      nextPlayer.cash < bailCost &&
      nextPlayer.jailCardIds.length === 0 &&
      autoSkipDepth < total
    ) {
      nextPlayer.jailTurnsLeft = Math.max(0, nextPlayer.jailTurnsLeft - 1);
      addFeed(
        state,
        events,
        "JAIL_AUTO_SKIP",
        `${nextPlayer.nickname} has $${nextPlayer.cash} (cannot pay $${bailCost} bail) — Jail turn skipped automatically (${nextPlayer.jailTurnsLeft} left).`,
        now,
        { playerId: nextPlayer.playerId }
      );
      advanceToNextPlayer(state, events, now, autoSkipDepth + 1);
      return;
    }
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

function pruneUnfundedCashAuctionBidders(
  state: BusinessState,
  events: BusinessEngineEvent[],
  now: number
): boolean {
  const auc = state.cashAuction;
  if (!auc) return false;
  const minBid = auc.highestBid === 0 ? 10 : auc.highestBid + 1;
  for (const id of auc.eligibleIds) {
    if (id === auc.highestBidderId || auc.passedIds.includes(id)) continue;
    const p = state.players[id];
    if (!p || p.bankrupt || p.cash < minBid) {
      auc.passedIds.push(id);
    }
  }
  const remaining = auc.eligibleIds.filter((id) => !auc.passedIds.includes(id));
  if (
    remaining.length === 0 ||
    (remaining.length === 1 && auc.highestBidderId !== null && remaining[0] === auc.highestBidderId)
  ) {
    settleCashAuction(state, events, now);
    return true;
  }
  return false;
}

function startCashAuctionOrEnd(
  state: BusinessState,
  player: BusinessPlayerState,
  tile: TileDef,
  events: BusinessEngineEvent[],
  now: number
): void {
  const alive = getActivePlayers(state);
  if (state.rulesMode === "monopoly" && alive.length >= 2) {
    const deadlineAt = now + MONOPOLY_ECONOMY.cashAuctionWindowMs;
    state.cashAuction = {
      tileIndex: tile.index,
      highestBid: 0,
      highestBidderId: null,
      passedIds: [],
      eligibleIds: alive.map((p) => p.playerId),
      deadlineAt,
    };
    state.phase = "CASH_AUCTION";
    state.phaseDeadlineAt = deadlineAt;
    addFeed(
      state,
      events,
      "CASH_AUCTION_START",
      `Bank auction opened for ${tile.name} (list price $${tile.price})!`,
      now,
      { playerId: player.playerId, tileIndex: tile.index }
    );
    pruneUnfundedCashAuctionBidders(state, events, now);
    return;
  }
  enterPostActionOrEnd(state, player, events, now);
}

function settleCashAuction(
  state: BusinessState,
  events: BusinessEngineEvent[],
  now: number
): void {
  const auc = state.cashAuction;
  if (!auc) return;
  const tile = getBoardTiles(state)[auc.tileIndex]!;
  const prop = state.properties[auc.tileIndex]!;
  const activePlayer = state.players[getActivePlayerId(state)]!;

  if (auc.highestBidderId && auc.highestBid > 0) {
    const winner = state.players[auc.highestBidderId]!;
    if (!winner.bankrupt && winner.cash >= auc.highestBid) {
      applyBankDelta(state, winner.playerId, -auc.highestBid);
      prop.ownerId = winner.playerId;
      prop.level = 0;
      prop.mortgaged = false;
      addFeed(
        state,
        events,
        "BOUGHT",
        `${winner.nickname} won ${tile.name} at auction for $${auc.highestBid}!`,
        now,
        { playerId: winner.playerId, tileIndex: tile.index }
      );
    }
  } else {
    addFeed(
      state,
      events,
      "CASH_AUCTION_NONE",
      `No bids for ${tile.name} — returned to the Bank.`,
      now,
      { tileIndex: tile.index }
    );
  }

  state.cashAuction = null;
  enterPostActionOrEnd(state, activePlayer, events, now);
}

function resolveLandedTile(
  state: BusinessState,
  player: BusinessPlayerState,
  events: BusinessEngineEvent[],
  now: number,
  rng: RngFn,
  rentMultiplier = 1,
  fixedUtilityRent?: number
): void {
  const tile = getBoardTiles(state)[player.position]!;

  if (tile.kind === "start") {
    const landingBonus = 50;
    applyBankDelta(state, player.playerId, landingBonus);
    addFeed(
      state,
      events,
      "START_LAND_BONUS",
      `${player.nickname} landed directly on ${tile.name} (+$${landingBonus} extra bonus)!`,
      now,
      { playerId: player.playerId, tileIndex: tile.index }
    );
    enterPostActionOrEnd(state, player, events, now);
    return;
  }

  if (tile.kind === "free_parking") {
    addFeed(
      state,
      events,
      "FREE_PARKING",
      `${player.nickname} rested at Free Parking.`,
      now,
      { playerId: player.playerId, tileIndex: tile.index }
    );
    enterPostActionOrEnd(state, player, events, now);
    return;
  }

  if (tile.kind === "go_to_jail") {
    sendPlayerToJail(state, player, events, now);
    return;
  }

  if (tile.kind === "jail") {
    if (state.rulesMode === "monopoly") {
      addFeed(
        state,
        events,
        "JUST_VISITING",
        `${player.nickname} is Just Visiting Jail.`,
        now,
        { playerId: player.playerId, tileIndex: tile.index }
      );
      enterPostActionOrEnd(state, player, events, now);
    } else {
      sendPlayerToJail(state, player, events, now);
    }
    return;
  }

  if (tile.kind === "tax") {
    const tax = tile.taxAmount ?? 100;
    applyBankDelta(state, player.playerId, -tax);
    addFeed(
      state,
      events,
      "TAX_PAID",
      `${player.nickname} paid $${tax} for ${tile.name}.`,
      now,
      { playerId: player.playerId, tileIndex: tile.index }
    );
    enterPostActionOrEnd(state, player, events, now);
    return;
  }

  if (tile.kind === "chance") {
    const cardId = drawTopCardId(state, rng, tile.deckKind);
    const card = getCardDef(state, cardId);
    const preview = describePendingCardPreview(state, player, card);
    state.pendingCard = {
      cardId,
      drawerId: player.playerId,
      deck: card.deck,
      text: card.text,
      rewardLabel: preview.rewardLabel,
      outcomeTone: preview.outcomeTone,
    };
    state.phase = "CARD_POPUP";
    state.phaseDeadlineAt = now + Math.max(18000, state.settings.turnTimerSec * 1000);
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
      tradeBoxOpen: false,
      offeredTileIndex: null,
      proposals: [],
      offerDeadlineAt: null,
      selectedBidderId: null,
      origin: "tile",
      returnBonusRoll: state.bonusRollPending,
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
      startCashAuctionOrEnd(state, player, tile, events, now);
    }
    return;
  }

  if (prop.ownerId === player.playerId) {
    enterPostActionOrEnd(state, player, events, now);
    return;
  }

  if (prop.mortgaged) {
    addFeed(
      state,
      events,
      "MORTGAGED_RENT_FREE",
      `${tile.name} is mortgaged — ${player.nickname} pays $0 rent.`,
      now,
      { playerId: player.playerId, tileIndex: tile.index }
    );
    enterPostActionOrEnd(state, player, events, now);
    return;
  }

  // Pay rent to owner (even if owner is in jail!)
  const owner = state.players[prop.ownerId]!;
  const rent =
    fixedUtilityRent !== undefined
      ? fixedUtilityRent
      : computeTileRent(state, tile.index) * rentMultiplier;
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

  state.lastRentPaid = {
    id: `rent-${state.nextEventSeq}`,
    payerId: player.playerId,
    payerName: player.nickname,
    payerColor: player.tokenColor,
    ownerId: owner.playerId,
    ownerName: owner.nickname,
    ownerColor: owner.tokenColor,
    tileIndex: tile.index,
    tileName: tile.name,
    amount: rent,
    at: now,
  };

  enterPostActionOrEnd(state, player, events, now);
}

function describePendingCardPreview(
  state: BusinessState,
  player: BusinessPlayerState,
  card: LuckyCardDef
): { rewardLabel: string; outcomeTone: "gain" | "loss" | "move" | "jail" | "neutral" } {
  const eff = card.effect;
  const boardTiles = getBoardTiles(state);
  const othersCount = getActivePlayers(state).filter((p) => p.playerId !== player.playerId).length;
  switch (eff.kind) {
    case "get_out_of_jail":
      return { rewardLabel: "Keep Card: Get Out of Jail Free", outcomeTone: "gain" };
    case "cash":
      return eff.delta >= 0
        ? { rewardLabel: `Reward: +$${eff.delta}`, outcomeTone: "gain" }
        : { rewardLabel: `Fee: -$${Math.abs(eff.delta)}`, outcomeTone: "loss" };
    case "pay_each_player":
      return {
        rewardLabel: `Pay -$${eff.amount * othersCount} ($${eff.amount} × ${othersCount})`,
        outcomeTone: othersCount > 0 ? "loss" : "neutral",
      };
    case "collect_each_player":
      return {
        rewardLabel: `Reward: +$${eff.amount * othersCount} ($${eff.amount} × ${othersCount})`,
        outcomeTone: othersCount > 0 ? "gain" : "neutral",
      };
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
      return bill > 0
        ? { rewardLabel: `Repairs: -$${bill} (${houses}h, ${hotels} hotel)`, outcomeTone: "loss" }
        : { rewardLabel: "$0 Repairs (No buildings)", outcomeTone: "neutral" };
    }
    case "go_to_jail":
      return { rewardLabel: "Sent to Jail", outcomeTone: "jail" };
    case "move_to": {
      const targetName = boardTiles[eff.tileIndex]?.name ?? "Tile";
      const passesStart =
        eff.forceSalary ||
        (eff.allowSalary &&
          (eff.tileIndex < player.position || eff.tileIndex === 0) &&
          !(eff.tileIndex === 0 && player.position === 0 && !eff.forceSalary));
      return {
        rewardLabel: passesStart ? `Move → ${targetName} (+$200)` : `Move → ${targetName}`,
        outcomeTone: passesStart ? "gain" : "move",
      };
    }
    case "move_nearest":
      return {
        rewardLabel: eff.utilityDiceMultiplier
          ? `Nearest Utility (${eff.utilityDiceMultiplier}× Dice)`
          : eff.multiplier > 1
          ? `Nearest Transport (${eff.multiplier}× Rent)`
          : "Move → Nearest Hub",
        outcomeTone: "move",
      };
    case "move_back":
      return { rewardLabel: `Go Back ${eff.steps} Spaces`, outcomeTone: "move" };
  }
}

function recordResolvedCard(
  state: BusinessState,
  player: BusinessPlayerState,
  card: LuckyCardDef,
  rewardLabel: string,
  outcomeTone: "gain" | "loss" | "move" | "jail" | "neutral",
  now: number
): void {
  state.lastResolvedCard = {
    cardId: card.id,
    drawerId: player.playerId,
    drawerName: player.nickname,
    deck: card.deck,
    text: card.text,
    rewardLabel,
    outcomeTone,
    resolvedAt: now,
  };
}

function resolveCardEffect(
  state: BusinessState,
  player: BusinessPlayerState,
  cardId: string,
  events: BusinessEngineEvent[],
  now: number,
  rng: RngFn
): void {
  const card = getCardDef(state, cardId);
  const eff = card.effect;
  const boardLen = state.boardSize;

  if (eff.kind === "get_out_of_jail") {
    player.jailCardIds.push(cardId);
    state.heldJailCards[cardId] = player.playerId;
    recordResolvedCard(state, player, card, "Kept: Get Out of Jail Free", "gain", now);
    enterPostActionOrEnd(state, player, events, now);
    return;
  }

  returnCardToDiscard(state, cardId);

  switch (eff.kind) {
    case "cash": {
      applyBankDelta(state, player.playerId, eff.delta);
      recordResolvedCard(
        state,
        player,
        card,
        eff.delta >= 0 ? `Got +$${eff.delta}` : `Paid -$${Math.abs(eff.delta)}`,
        eff.delta >= 0 ? "gain" : "loss",
        now
      );
      enterPostActionOrEnd(state, player, events, now);
      return;
    }
    case "pay_each_player": {
      const others = getActivePlayers(state).filter((p) => p.playerId !== player.playerId);
      for (const other of others) {
        player.cash -= eff.amount;
        other.cash += eff.amount;
      }
      recordResolvedCard(
        state,
        player,
        card,
        others.length > 0
          ? `Paid -$${eff.amount * others.length} ($${eff.amount} × ${others.length})`
          : "No other players to pay",
        others.length > 0 ? "loss" : "neutral",
        now
      );
      enterPostActionOrEnd(state, player, events, now);
      return;
    }
    case "collect_each_player": {
      const others = getActivePlayers(state).filter((p) => p.playerId !== player.playerId);
      for (const other of others) {
        other.cash -= eff.amount;
        player.cash += eff.amount;
      }
      recordResolvedCard(
        state,
        player,
        card,
        others.length > 0
          ? `Collected +$${eff.amount * others.length} ($${eff.amount} × ${others.length})`
          : "No other players",
        others.length > 0 ? "gain" : "neutral",
        now
      );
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
      recordResolvedCard(
        state,
        player,
        card,
        bill > 0 ? `Paid -$${bill} repairs` : "No buildings ($0 repairs)",
        bill > 0 ? "loss" : "neutral",
        now
      );
      enterPostActionOrEnd(state, player, events, now);
      return;
    }
    case "go_to_jail": {
      recordResolvedCard(state, player, card, "Sent directly to Jail", "jail", now);
      sendPlayerToJail(state, player, events, now);
      return;
    }
    case "move_to": {
      const oldPos = player.position;
      const target = eff.tileIndex;
      const passedOrLandedStart =
        eff.forceSalary || (eff.allowSalary && (target < oldPos || target === 0));
      const gotSalary = Boolean(
        passedOrLandedStart && !(target === 0 && oldPos === 0 && !eff.forceSalary)
      );
      const targetName = getBoardTiles(state)[target]?.name ?? "Tile";
      player.position = target;
      if (gotSalary) {
        applyBankDelta(state, player.playerId, ECONOMY_CONFIG.startSalary);
        addFeed(state, events, "SALARY", `${player.nickname} collected +$200 GO salary.`, now, {
          playerId: player.playerId,
        });
      }
      recordResolvedCard(
        state,
        player,
        card,
        gotSalary ? `Moved → ${targetName} (+$200 GO)` : `Moved → ${targetName}`,
        gotSalary ? "gain" : "move",
        now
      );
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
        const d = (t - oldPos + boardLen) % boardLen;
        const stepDist = d === 0 ? boardLen : d;
        if (stepDist < bestDist) {
          bestDist = stepDist;
          bestTarget = t;
        }
      }
      const targetName = getBoardTiles(state)[bestTarget]?.name ?? "Tile";
      const gotSalary = bestTarget < oldPos;
      player.position = bestTarget;
      if (gotSalary) {
        applyBankDelta(state, player.playerId, ECONOMY_CONFIG.startSalary);
        addFeed(state, events, "SALARY", `${player.nickname} collected +$200 GO salary.`, now, {
          playerId: player.playerId,
        });
      }
      recordResolvedCard(
        state,
        player,
        card,
        gotSalary ? `Moved → ${targetName} (+$200 GO)` : `Moved → ${targetName}`,
        gotSalary ? "gain" : "move",
        now
      );
      if (checkBankruptcyAndWin(state, events, now)) return;

      let fixedUtilRent: number | undefined;
      if (eff.utilityDiceMultiplier && state.rulesMode === "monopoly") {
        const prop = state.properties[bestTarget];
        if (prop?.ownerId && prop.ownerId !== player.playerId && !prop.mortgaged) {
          const d1 = Math.floor(rng() * 6) + 1;
          const d2 = Math.floor(rng() * 6) + 1;
          fixedUtilRent = (d1 + d2) * eff.utilityDiceMultiplier;
        }
      }

      resolveLandedTile(state, player, events, now, rng, eff.multiplier, fixedUtilRent);
      return;
    }
    case "move_back": {
      const newPos = (player.position - eff.steps + boardLen) % boardLen;
      const targetName = getBoardTiles(state)[newPos]?.name ?? "Tile";
      player.position = newPos;
      recordResolvedCard(state, player, card, `Moved back ${eff.steps} → ${targetName}`, "move", now);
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
  const rulesMode = getRulesMode(settings);
  const boardTiles = rulesMode === "monopoly" ? MONOPOLY_TILES : BOARD_TILES;
  const boardSize: 28 | 40 = rulesMode === "monopoly" ? 40 : 28;

  const ordered = shuffleWithRng(participants, rng);
  const players: Record<string, BusinessPlayerState> = {};
  const playerOrder: string[] = [];
  let initialCashSum = 0;

  ordered.forEach((p, idx) => {
    playerOrder.push(p.playerId);
    const cash =
      rulesMode === "monopoly"
        ? MONOPOLY_ECONOMY.startingCash
        : ECONOMY_CONFIG.startingCashBase + (ECONOMY_CONFIG.seatCompensation[idx] ?? 150);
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
  for (const t of boardTiles) {
    properties[t.index] = { tileIndex: t.index, ownerId: null, level: 0, mortgaged: false };
  }

  return {
    rulesMode,
    boardSize,
    settings: { ...settings, rulesMode },
    hostId,
    phase: "ROLL",
    playerOrder,
    activeTurnIndex: 0,
    roundNumber: 1,
    startedAt: now,
    phaseDeadlineAt: now + settings.turnTimerSec * 1000,
    bonusRollPending: false,
    consecutiveDoubles: 0,
    players,
    properties,
    deck:
      rulesMode === "monopoly"
        ? []
        : rulesMode === "bankroll_in"
        ? shuffleWithRng(
            INDIAN_LUCKY_CARDS.map((c) => c.id),
            rng
          )
        : shuffleWithRng(
            LUCKY_CARDS.map((c) => c.id),
            rng
          ),
    discardPile: [],
    chanceDeck:
      rulesMode === "monopoly"
        ? shuffleWithRng(
            MONOPOLY_CHANCE_CARDS.map((c) => c.id),
            rng
          )
        : undefined,
    chanceDiscard: rulesMode === "monopoly" ? [] : undefined,
    chestDeck:
      rulesMode === "monopoly"
        ? shuffleWithRng(
            MONOPOLY_CHEST_CARDS.map((c) => c.id),
            rng
          )
        : undefined,
    chestDiscard: rulesMode === "monopoly" ? [] : undefined,
    heldJailCards: {},
    housesRemaining:
      rulesMode === "monopoly" ? MONOPOLY_ECONOMY.totalHousesSupply : undefined,
    hotelsRemaining:
      rulesMode === "monopoly" ? MONOPOLY_ECONOMY.totalHotelsSupply : undefined,
    pendingBuyTile: null,
    pendingCard: null,
    lastResolvedCard: null,
    lastRentPaid: null,
    auction: null,
    cashAuction: null,
    lastRoll: null,
    winnerId: null,
    endReason: null,
    feed: [
      {
        id: "bc-0",
        text:
          rulesMode === "monopoly"
            ? "Business Game 🇮🇳 started! Roll the dice to move."
            : rulesMode === "bankroll_in"
            ? "Indian Bankroll 🇮🇳 started! Roll the die to move."
            : "Match started! Roll the die to move.",
        at: now,
      },
    ],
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
    if (state.phase === "CASH_AUCTION" && state.cashAuction) {
      settleCashAuction(state, events, now);
      return { state, events };
    }

    if (state.phase === "AUCTION_BID" && state.auction) {
      state.phase = "AUCTION_REVIEW";
      state.phaseDeadlineAt = now + state.settings.turnTimerSec * 1000;
      const initiator = state.players[state.auction.initiatorId];
      const count = state.auction.proposals.length;
      addFeed(
        state,
        events,
        "AUCTION_WINDOW_CLOSED",
        count > 0
          ? `Trading window closed! ${initiator?.nickname ?? "Player"} is selecting a ticket from ${count} offer(s).`
          : `Trading window closed with no opponent tickets — ${initiator?.nickname ?? "Player"} may retrieve their ticket.`,
        now,
        { playerId: state.auction.initiatorId }
      );
      return { state, events };
    }

    if (state.phase === "AUCTION_REVIEW" && state.auction) {
      const origin = state.auction.origin ?? "tile";
      const retBonus = Boolean(state.auction.returnBonusRoll);
      state.auction = null;
      addFeed(
        state,
        events,
        "AUCTION_REVIEW_TIMEOUT",
        "Trade selection timed out; original ticket returned.",
        now
      );
      if (origin === "turn") {
        state.bonusRollPending = retBonus;
        state.phase = "ROLL";
        state.phaseDeadlineAt = now + state.settings.turnTimerSec * 1000;
      } else {
        enterPostActionOrEnd(state, state.players[activeId]!, events, now);
      }
      return { state, events };
    }

    if (state.phase === "CARD_POPUP") {
      return applyAction(prevState, { type: "ACK_CARD", playerId: activeId }, now, rng);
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

    // Auto-resolve current pending phase while preserving the incremented consecutiveTimeouts count
    const nextTimeouts = activePlayer.consecutiveTimeouts;
    const preserveTimeouts = (res: ReturnType<typeof applyAction>): ReturnType<typeof applyAction> => {
      if (res.state.players[activeId] && !res.state.players[activeId]!.bankrupt) {
        res.state.players[activeId]!.consecutiveTimeouts = nextTimeouts;
      }
      return res;
    };

    if (state.phase === "JAIL_DECISION") {
      return preserveTimeouts(
        applyAction(prevState, { type: "WAIT_JAIL", playerId: activeId }, now, rng)
      );
    }
    if (state.phase === "ROLL") {
      return preserveTimeouts(
        applyAction(prevState, { type: "ROLL", playerId: activeId }, now, rng)
      );
    }
    if (state.phase === "BUY_PROMPT") {
      return preserveTimeouts(
        applyAction(prevState, { type: "SKIP_BUY", playerId: activeId }, now, rng)
      );
    }
    if (state.phase === "AUCTION_SELECT") {
      return preserveTimeouts(
        applyAction(prevState, { type: "AUCTION_CANCEL", playerId: activeId }, now, rng)
      );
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
    return preserveTimeouts(
      applyAction(prevState, { type: "END_TURN", playerId: activeId }, now, rng)
    );
  }

  const actor = state.players[action.playerId];
  if (!actor || actor.bankrupt) {
    return { state, events, error: "Inactive or bankrupt player." };
  }

  if (action.type === "RESIGN") {
    const wasActive = getActivePlayerId(state) === actor.playerId;
    forfeitOrBankruptPlayer(state, actor.playerId, events, now, "resigned from the game.");
    if (!checkBankruptcyAndWin(state, events, now) && wasActive) {
      advanceToNextPlayer(state, events, now);
    }
    return { state, events };
  }

  // Cash auction bidding belongs to any eligible non-bankrupt player
  if (action.type === "CASH_BID") {
    if (state.phase !== "CASH_AUCTION" || !state.cashAuction) {
      return { state, events, error: "No active cash auction." };
    }
    const auc = state.cashAuction;
    if (!auc.eligibleIds.includes(actor.playerId) || auc.passedIds.includes(actor.playerId)) {
      return { state, events, error: "You have already passed this auction." };
    }
    const minBid = auc.highestBid === 0 ? 10 : auc.highestBid + 1;
    const sym = isInrMode(state) ? "₹" : "$";
    if (!Number.isFinite(action.amount) || action.amount < minBid) {
      return { state, events, error: `Bid must be at least ${sym}${minBid}.` };
    }
    if (actor.cash < action.amount) {
      return { state, events, error: `You only have ${sym}${actor.cash}.` };
    }
    auc.highestBid = Math.floor(action.amount);
    auc.highestBidderId = actor.playerId;
    auc.deadlineAt = now + MONOPOLY_ECONOMY.cashAuctionWindowMs;
    state.phaseDeadlineAt = auc.deadlineAt;
    const tileName = getBoardTiles(state)[auc.tileIndex]!.name;
    addFeed(
      state,
      events,
      "CASH_BID",
      `${actor.nickname} bid $${auc.highestBid} for ${tileName}.`,
      now,
      { playerId: actor.playerId, tileIndex: auc.tileIndex }
    );
    pruneUnfundedCashAuctionBidders(state, events, now);
    return { state, events };
  }

  if (action.type === "CASH_PASS") {
    if (state.phase !== "CASH_AUCTION" || !state.cashAuction) {
      return { state, events, error: "No active cash auction." };
    }
    const auc = state.cashAuction;
    if (!auc.passedIds.includes(actor.playerId)) {
      auc.passedIds.push(actor.playerId);
    }
    const remaining = auc.eligibleIds.filter((id) => !auc.passedIds.includes(id));
    if (
      remaining.length === 0 ||
      (remaining.length === 1 && auc.highestBidderId !== null && remaining[0] === auc.highestBidderId)
    ) {
      settleCashAuction(state, events, now);
    }
    return { state, events };
  }

  // Only non-active players may contribute or withdraw tickets during AUCTION_BID phase
  if (action.type === "AUCTION_BID") {
    if (state.phase !== "AUCTION_BID" || !state.auction) {
      return { state, events, error: "No active trading window." };
    }
    if (state.auction.offerDeadlineAt !== null && now > state.auction.offerDeadlineAt) {
      return { state, events, error: "Trading window has already closed." };
    }
    if (action.playerId === state.auction.initiatorId) {
      return { state, events, error: "Initiator cannot bid on their own trade box." };
    }
    if (action.tileIndex === state.auction.offeredTileIndex) {
      return { state, events, error: "That ticket is already in the offer slot." };
    }
    const alreadyUsedInBox = state.auction.proposals.some(
      (p) => p.bidderId !== action.playerId && p.tileIndex === action.tileIndex
    );
    if (alreadyUsedInBox) {
      return { state, events, error: "Ticket is already part of an active trade." };
    }
    if (!isTradableProperty(state, action.playerId, action.tileIndex)) {
      return { state, events, error: "Property cannot be traded while block has buildings." };
    }
    const existing = state.auction.proposals.findIndex((p) => p.bidderId === action.playerId);
    const tileName = getBoardTiles(state)[action.tileIndex]!.name;
    if (existing >= 0) {
      state.auction.proposals[existing] = {
        bidderId: action.playerId,
        tileIndex: action.tileIndex,
        submittedAt: now,
      };
      addFeed(
        state,
        events,
        "AUCTION_BID_UPDATED",
        `${actor.nickname} updated their trade box ticket to ${tileName}.`,
        now,
        { playerId: action.playerId, tileIndex: action.tileIndex }
      );
    } else {
      state.auction.proposals.push({
        bidderId: action.playerId,
        tileIndex: action.tileIndex,
        submittedAt: now,
      });
      addFeed(
        state,
        events,
        "AUCTION_BID",
        `${actor.nickname} placed ${tileName} into the trading box!`,
        now,
        { playerId: action.playerId, tileIndex: action.tileIndex }
      );
    }
    state.auction.passedBidderIds = (state.auction.passedBidderIds ?? []).filter(
      (id) => id !== action.playerId
    );
    return { state, events };
  }

  if (action.type === "AUCTION_PASS_BID") {
    if (state.phase !== "AUCTION_BID" || !state.auction) {
      return { state, events, error: "No open trading window to pass." };
    }
    if (action.playerId === state.auction.initiatorId) {
      return { state, events, error: "Initiator cannot pass own trade box." };
    }
    state.auction.proposals = state.auction.proposals.filter((p) => p.bidderId !== action.playerId);
    const passed = new Set(state.auction.passedBidderIds ?? []);
    passed.add(action.playerId);
    state.auction.passedBidderIds = [...passed];

    const opponents = getActivePlayers(state).filter(
      (p) => p.playerId !== state.auction!.initiatorId
    );
    addFeed(
      state,
      events,
      "AUCTION_PASS_BID",
      `${actor.nickname} passed on this trade.`,
      now,
      { playerId: action.playerId }
    );

    if (opponents.every((op) => passed.has(op.playerId))) {
      state.phase = "AUCTION_REVIEW";
      state.phaseDeadlineAt = now + state.settings.turnTimerSec * 1000;
      addFeed(
        state,
        events,
        "AUCTION_WINDOW_CLOSED",
        "All opponents passed — initiator may retrieve their ticket.",
        now
      );
    }
    return { state, events };
  }

  if (action.type === "AUCTION_WITHDRAW_BID") {
    if (state.phase !== "AUCTION_BID" || !state.auction) {
      return { state, events, error: "No open trading window to withdraw from." };
    }
    if (action.playerId === state.auction.initiatorId) {
      return { state, events, error: "Use Retrieve Ticket for your offered ticket." };
    }
    const idx = state.auction.proposals.findIndex((p) => p.bidderId === action.playerId);
    if (idx < 0) {
      return { state, events, error: "You have not contributed a ticket yet." };
    }
    const removed = state.auction.proposals.splice(idx, 1)[0]!;
    if (state.auction.selectedBidderId === action.playerId) {
      state.auction.selectedBidderId = null;
    }
    const tileName = getBoardTiles(state)[removed.tileIndex]?.name ?? "ticket";
    addFeed(
      state,
      events,
      "AUCTION_BID_REMOVED",
      `${actor.nickname} removed ${tileName} from the trading box.`,
      now,
      { playerId: action.playerId }
    );
    return { state, events };
  }

  // All other actions belong to the active turn player
  if (action.playerId !== activeId) {
    return { state, events, error: "Wait for your turn." };
  }

  // Any manual action resets consecutive timeout streak
  actor.consecutiveTimeouts = 0;

  if (
    actor.cash < 0 &&
    action.type !== "SELL_BUILDING" &&
    action.type !== "SELL_PROPERTY" &&
    action.type !== "MORTGAGE"
  ) {
    return {
      state,
      events,
      error: "Cash is negative — sell buildings, mortgage, or sell properties to get back to $0+.",
    };
  }

  const boardTiles = getBoardTiles(state);

  switch (action.type) {
    case "PAY_JAIL": {
      if (state.phase !== "JAIL_DECISION") {
        return { state, events, error: "Not in jail decision." };
      }
      const bailCost = getBailCost(state);
      const sym = isInrMode(state) ? "₹" : "$";
      if (actor.cash < bailCost) {
        return { state, events, error: `Need ${sym}${bailCost} to pay bail.` };
      }
      applyBankDelta(state, actor.playerId, -bailCost);
      actor.jailTurnsLeft = 0;
      state.phase = "ROLL";
      state.phaseDeadlineAt = now + state.settings.turnTimerSec * 1000;
      addFeed(
        state,
        events,
        "JAIL_BAIL",
        `${actor.nickname} paid ${sym}${bailCost} bail and is free!`,
        now,
        { playerId: actor.playerId }
      );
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
      returnCardToDiscard(state, cid);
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
      // In Monopoly mode, rolling during JAIL_DECISION attempts doubles!
      if (state.phase === "JAIL_DECISION" && state.rulesMode === "monopoly") {
        const d1 = Math.floor(rng() * 6) + 1;
        const d2 = Math.floor(rng() * 6) + 1;
        const total = d1 + d2;
        const isDoubles = d1 === d2;
        actor.jailTurnsLeft = Math.max(0, actor.jailTurnsLeft - 1);

        if (isDoubles) {
          actor.jailTurnsLeft = 0;
          state.bonusRollPending = false;
          state.consecutiveDoubles = 0;
          const oldPos = actor.position;
          const newPos = (oldPos + total) % state.boardSize;
          actor.position = newPos;
          state.lastRoll = {
            value: total,
            dice: [d1, d2],
            isDoubles: true,
            rolledById: actor.playerId,
            fromPos: oldPos,
            toPos: newPos,
            at: now,
          };
          addFeed(
            state,
            events,
            "JAIL_DOUBLES_ESCAPE",
            `${actor.nickname} rolled doubles (${d1}+${d2}) to break out of Jail → ${boardTiles[newPos]!.name}!`,
            now,
            { playerId: actor.playerId, tileIndex: newPos }
          );
          resolveLandedTile(state, actor, events, now, rng);
          return { state, events };
        }

        if (actor.jailTurnsLeft === 0) {
          const bailCost = getBailCost(state);
          applyBankDelta(state, actor.playerId, -bailCost);
          addFeed(
            state,
            events,
            "JAIL_FORCED_BAIL",
            `${actor.nickname} missed 3rd doubles (${d1}+${d2}) and paid $${bailCost} bail → moving ${total}.`,
            now,
            { playerId: actor.playerId }
          );
          if (checkBankruptcyAndWin(state, events, now)) return { state, events };
          if (actor.bankrupt) {
            advanceToNextPlayer(state, events, now);
            return { state, events };
          }
          const oldPos = actor.position;
          const newPos = (oldPos + total) % state.boardSize;
          actor.position = newPos;
          state.bonusRollPending = false;
          state.consecutiveDoubles = 0;
          state.lastRoll = {
            value: total,
            dice: [d1, d2],
            isDoubles: false,
            rolledById: actor.playerId,
            fromPos: oldPos,
            toPos: newPos,
            at: now,
          };
          resolveLandedTile(state, actor, events, now, rng);
          return { state, events };
        }

        state.lastRoll = {
          value: total,
          dice: [d1, d2],
          isDoubles: false,
          rolledById: actor.playerId,
          fromPos: actor.position,
          toPos: actor.position,
          at: now,
        };
        addFeed(
          state,
          events,
          "JAIL_STAY",
          `${actor.nickname} rolled ${d1}+${d2} (no doubles) and remains in Jail (${actor.jailTurnsLeft} tries left).`,
          now,
          { playerId: actor.playerId }
        );
        advanceToNextPlayer(state, events, now);
        return { state, events };
      }

      if (
        state.phase !== "ROLL" &&
        !(state.phase === "POST_ACTION" && state.bonusRollPending)
      ) {
        return { state, events, error: "Cannot roll right now." };
      }

      if (state.rulesMode === "monopoly") {
        const d1 = Math.floor(rng() * 6) + 1;
        const d2 = Math.floor(rng() * 6) + 1;
        const roll = d1 + d2;
        const isDoubles = d1 === d2;

        if (isDoubles && state.consecutiveDoubles + 1 >= 3) {
          state.lastRoll = {
            value: roll,
            dice: [d1, d2],
            isDoubles: true,
            rolledById: actor.playerId,
            fromPos: actor.position,
            toPos: MONOPOLY_ECONOMY.jailTileIndex,
            at: now,
          };
          addFeed(
            state,
            events,
            "THREE_DOUBLES_JAIL",
            `${actor.nickname} rolled 3 consecutive doubles (${d1}+${d2})! Sent straight to Jail!`,
            now,
            { playerId: actor.playerId, tileIndex: MONOPOLY_ECONOMY.jailTileIndex }
          );
          sendPlayerToJail(state, actor, events, now);
          return { state, events };
        }

        const oldPos = actor.position;
        const newPos = (oldPos + roll) % state.boardSize;
        const passedGo = oldPos + roll >= state.boardSize;

        actor.position = newPos;
        state.consecutiveDoubles = isDoubles ? state.consecutiveDoubles + 1 : 0;
        state.bonusRollPending = isDoubles;
        state.lastRoll = {
          value: roll,
          dice: [d1, d2],
          isDoubles,
          rolledById: actor.playerId,
          fromPos: oldPos,
          toPos: newPos,
          at: now,
        };

        addFeed(
          state,
          events,
          "ROLLED",
          `${actor.nickname} rolled ${d1}+${d2} (${roll}) → ${boardTiles[newPos]!.name}${
            isDoubles ? " (Doubles! Roll Again)" : ""
          }`,
          now,
          { playerId: actor.playerId, tileIndex: newPos }
        );

        if (passedGo) {
          applyBankDelta(state, actor.playerId, MONOPOLY_ECONOMY.passStartSalary);
          addFeed(state, events, "SALARY", `${actor.nickname} passed GO (+$200 salary).`, now, {
            playerId: actor.playerId,
          });
          if (checkBankruptcyAndWin(state, events, now)) return { state, events };
        }

        resolveLandedTile(state, actor, events, now, rng);
        return { state, events };
      }

      // Bankroll 1-die roll
      const roll = Math.floor(rng() * 6) + 1;
      const oldPos = actor.position;
      const newPos = (oldPos + roll) % state.boardSize;
      const passedStart = oldPos + roll >= state.boardSize;

      actor.position = newPos;
      state.bonusRollPending = roll === 6;
      state.lastRoll = {
        value: roll,
        dice: [roll, roll],
        rolledById: actor.playerId,
        fromPos: oldPos,
        toPos: newPos,
        at: now,
      };
      // Keep Bankroll dice undefined for 1-die UI rendering
      delete state.lastRoll.dice;

      addFeed(
        state,
        events,
        "ROLLED",
        `${actor.nickname} rolled a ${roll} → ${boardTiles[newPos]!.name}${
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
      const tile = boardTiles[state.pendingBuyTile]!;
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
      prop.mortgaged = false;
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
      const tile = boardTiles[state.pendingBuyTile]!;
      state.pendingBuyTile = null;
      addFeed(state, events, "SKIPPED_BUY", `${actor.nickname} passed on ${tile.name}.`, now, {
        playerId: actor.playerId,
        tileIndex: tile.index,
      });
      startCashAuctionOrEnd(state, actor, tile, events, now);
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
      const tile = boardTiles[action.tileIndex]!;
      const prop = state.properties[action.tileIndex]!;
      applyBankDelta(state, actor.playerId, -tile.housePrice);
      prop.level += 1;
      if (state.rulesMode === "monopoly") {
        if (prop.level === 5) {
          state.hotelsRemaining = Math.max(
            0,
            (state.hotelsRemaining ?? MONOPOLY_ECONOMY.totalHotelsSupply) - 1
          );
          state.housesRemaining =
            (state.housesRemaining ?? MONOPOLY_ECONOMY.totalHousesSupply) + 4;
        } else {
          state.housesRemaining = Math.max(
            0,
            (state.housesRemaining ?? MONOPOLY_ECONOMY.totalHousesSupply) - 1
          );
        }
      }
      const sym = state.rulesMode === "monopoly" ? "₹" : "$";
      const builtLabel = prop.level === 5 ? "a Hotel" : `House #${prop.level}`;
      addFeed(
        state,
        events,
        "BUILT",
        `${actor.nickname} built ${builtLabel} on ${tile.name} (-${sym}${tile.housePrice}).`,
        now,
        { playerId: actor.playerId, tileIndex: tile.index }
      );
      checkBankruptcyAndWin(state, events, now);
      return { state, events };
    }

    case "SELL_BUILDING": {
      const check = canSellBuildingOnTile(state, actor.playerId, action.tileIndex);
      if (!check.ok) return { state, events, error: check.reason };
      const tile = boardTiles[action.tileIndex]!;
      const prop = state.properties[action.tileIndex]!;
      const refund = Math.round(tile.housePrice * getBuildingSellRefundRatio(state));
      const wasHotel = prop.level === 5;
      prop.level -= 1;
      if (state.rulesMode === "monopoly") {
        if (wasHotel) {
          state.hotelsRemaining =
            (state.hotelsRemaining ?? MONOPOLY_ECONOMY.totalHotelsSupply) + 1;
          state.housesRemaining = Math.max(
            0,
            (state.housesRemaining ?? MONOPOLY_ECONOMY.totalHousesSupply) - 4
          );
        } else {
          state.housesRemaining =
            (state.housesRemaining ?? MONOPOLY_ECONOMY.totalHousesSupply) + 1;
        }
      }
      const sym = state.rulesMode === "monopoly" ? "₹" : "$";
      applyBankDelta(state, actor.playerId, refund);
      addFeed(
        state,
        events,
        "SOLD_BUILDING",
        `${actor.nickname} sold ${wasHotel ? "Hotel" : "House"} on ${tile.name} (+${sym}${refund}).`,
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
      const tile = boardTiles[action.tileIndex]!;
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

    case "MORTGAGE": {
      const check = canMortgageTile(state, actor.playerId, action.tileIndex);
      if (!check.ok) return { state, events, error: check.reason };
      const tile = boardTiles[action.tileIndex]!;
      const prop = state.properties[action.tileIndex]!;
      const cashGain = getMortgageValue(tile.price);
      prop.mortgaged = true;
      applyBankDelta(state, actor.playerId, cashGain);
      addFeed(
        state,
        events,
        "MORTGAGED",
        `${actor.nickname} mortgaged ${tile.name} (+$${cashGain}).`,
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

    case "UNMORTGAGE": {
      const check = canUnmortgageTile(state, actor.playerId, action.tileIndex);
      if (!check.ok) return { state, events, error: check.reason };
      const tile = boardTiles[action.tileIndex]!;
      const prop = state.properties[action.tileIndex]!;
      const cost = getUnmortgageCost(tile.price);
      prop.mortgaged = false;
      applyBankDelta(state, actor.playerId, -cost);
      addFeed(
        state,
        events,
        "UNMORTGAGED",
        `${actor.nickname} unmortgaged ${tile.name} (-$${cost}).`,
        now,
        { playerId: actor.playerId, tileIndex: tile.index }
      );
      checkBankruptcyAndWin(state, events, now);
      return { state, events };
    }

    case "OPEN_TRADE_BOX": {
      if (state.phase === "AUCTION_SELECT" && state.auction) {
        state.auction.tradeBoxOpen = true;
        return { state, events };
      }
      return {
        state,
        events,
        error: "Ticket trading is exclusive to the Auction space.",
      };
    }

    case "AUCTION_OFFER": {
      if (state.phase !== "AUCTION_SELECT" || !state.auction) {
        return { state, events, error: "Not selecting auction offer." };
      }
      if (!isTradableProperty(state, actor.playerId, action.tileIndex)) {
        return { state, events, error: "Selected property is not tradable." };
      }
      state.auction.tradeBoxOpen = true;
      state.auction.offeredTileIndex = action.tileIndex;
      state.auction.proposals = [];
      state.auction.passedBidderIds = [];
      state.auction.selectedBidderId = null;
      state.auction.offerDeadlineAt = now + ECONOMY_CONFIG.auctionOfferWindowMs;
      state.phase = "AUCTION_BID";
      state.phaseDeadlineAt = state.auction.offerDeadlineAt;
      addFeed(
        state,
        events,
        "AUCTION_OFFERED",
        `A player has offered a ticket! ${actor.nickname} placed ${boardTiles[action.tileIndex]!.name} into the trade box — you can trade too!`,
        now,
        { playerId: actor.playerId, tileIndex: action.tileIndex }
      );
      return { state, events };
    }

    case "AUCTION_REMOVE_OFFER": {
      if (
        (state.phase !== "AUCTION_BID" && state.phase !== "AUCTION_REVIEW") ||
        !state.auction
      ) {
        return { state, events, error: "No offered ticket to retrieve." };
      }
      if (state.phase === "AUCTION_REVIEW" && state.auction.proposals.length > 0) {
        // Still allow initiator to retrieve/decline offers cleanly
      }
      const oldIdx = state.auction.offeredTileIndex;
      state.auction.offeredTileIndex = null;
      state.auction.proposals = [];
      state.auction.passedBidderIds = [];
      state.auction.selectedBidderId = null;
      state.auction.offerDeadlineAt = null;
      state.phase = "AUCTION_SELECT";
      state.phaseDeadlineAt = now + state.settings.turnTimerSec * 1000;
      const oldName = oldIdx !== null ? boardTiles[oldIdx]?.name ?? "ticket" : "ticket";
      addFeed(
        state,
        events,
        "AUCTION_OFFER_RETRIEVED",
        `${actor.nickname} retrieved ${oldName} from the trading box.`,
        now,
        { playerId: actor.playerId }
      );
      return { state, events };
    }

    case "AUCTION_SELECT_TARGET": {
      if (
        (state.phase !== "AUCTION_REVIEW" && state.phase !== "AUCTION_BID") ||
        !state.auction
      ) {
        return { state, events, error: "No active trade box." };
      }
      if (action.bidderId !== null) {
        const exists = state.auction.proposals.some((p) => p.bidderId === action.bidderId);
        if (!exists) {
          return { state, events, error: "Selected opponent ticket was not found." };
        }
      }
      state.auction.selectedBidderId = action.bidderId;
      return { state, events };
    }

    case "AUCTION_ACCEPT": {
      if (
        (state.phase !== "AUCTION_BID" && state.phase !== "AUCTION_REVIEW") ||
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
        return { state, events, error: "Trade invalid due to building rules or ownership." };
      }

      const partner = state.players[proposal.bidderId];
      if (!partner || partner.bankrupt) {
        return { state, events, error: "Partner player is no longer active." };
      }

      state.properties[offeredIdx]!.ownerId = partner.playerId;
      state.properties[bidIdx]!.ownerId = actor.playerId;

      const isTileOrigin = (state.auction.origin ?? "tile") === "tile";
      const retBonus = Boolean(state.auction.returnBonusRoll);

      if (isTileOrigin) {
        applyBankDelta(state, actor.playerId, ECONOMY_CONFIG.auctionTradeBonus);
        applyBankDelta(state, partner.playerId, ECONOMY_CONFIG.auctionTradeBonus);
      }

      addFeed(
        state,
        events,
        "AUCTION_TRADED",
        `Trade successful! ${actor.nickname} swapped ${boardTiles[offeredIdx]!.name} ↔ ${
          boardTiles[bidIdx]!.name
        } with ${partner.nickname}${isTileOrigin ? " (+$100 bonus each)" : ""}!`,
        now,
        { playerId: actor.playerId }
      );

      state.auction = null;
      if (!isTileOrigin) {
        state.bonusRollPending = retBonus;
        state.phase = "ROLL";
        state.phaseDeadlineAt = now + state.settings.turnTimerSec * 1000;
        checkBankruptcyAndWin(state, events, now);
      } else {
        enterPostActionOrEnd(state, actor, events, now);
      }
      return { state, events };
    }

    case "AUCTION_CANCEL": {
      if (
        state.phase !== "AUCTION_SELECT" &&
        state.phase !== "AUCTION_BID" &&
        state.phase !== "AUCTION_REVIEW"
      ) {
        return { state, events, error: "No active auction." };
      }
      const isTurnOrigin = state.auction?.origin === "turn";
      const retBonus = Boolean(state.auction?.returnBonusRoll);
      state.auction = null;
      addFeed(state, events, "AUCTION_CANCELED", `${actor.nickname} closed the trade box.`, now, {
        playerId: actor.playerId,
      });
      if (isTurnOrigin) {
        state.bonusRollPending = retBonus;
        state.phase = "ROLL";
        state.phaseDeadlineAt = now + state.settings.turnTimerSec * 1000;
      } else {
        enterPostActionOrEnd(state, actor, events, now);
      }
      return { state, events };
    }

    case "END_TURN": {
      if (state.phase !== "POST_ACTION") {
        return { state, events, error: "Resolve current step before ending turn." };
      }
      if (state.bonusRollPending) {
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
