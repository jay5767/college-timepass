import { z } from "zod";
import type {
  AwardEntry,
  GameMeta,
  GameRankingEntry,
  GameResultSummary,
  RoomPlayer,
} from "@ctp/shared";
import type { ServerGameModule } from "../../core/GameRegistry.js";
import { MONOPOLY_ECONOMY } from "./monopolyConfig.js";
import {
  applyAction,
  calculateNetWorth,
  canBuildOnTile,
  canMortgageTile,
  canSellBuildingOnTile,
  canSellPropertyTile,
  canUnmortgageTile,
  computeTileRent,
  createInitialBusinessState,
  getActivePlayerId,
  getBoardTiles,
  getMortgageValue,
  getUnmortgageCost,
  listTradableProperties,
  playerOwnsFullBlock,
} from "./engine.js";
import type {
  BusinessAction,
  BusinessSettings,
  BusinessState,
} from "./types.js";

export const businessSettingsSchema = z.object({
  rulesMode: z.enum(["monopoly", "bankroll_in", "bankroll"]).default("monopoly"),
  netWorthGoal: z.coerce
    .number()
    .refine((n) => n === 0 || n === 3000 || n === 5000 || n === 7000, {
      message: "Goal must be Last Standing (0), $3,000, $5,000, or $7,000",
    }) as z.ZodType<0 | 3000 | 5000 | 7000>,
  maxRounds: z.coerce
    .number()
    .refine((n) => n === 30 || n === 50 || n === 0, {
      message: "Max rounds must be 30, 50, or unlimited (0)",
    }) as z.ZodType<30 | 50 | 0>,
  botMode: z.enum(["auto", "1_bot", "off"]),
  turnTimerSec: z.coerce.number().int().min(15).max(60),
});

const DEFAULT_BUSINESS_SETTINGS: BusinessSettings = {
  rulesMode: "monopoly",
  netWorthGoal: 0,
  maxRounds: 50,
  botMode: "auto",
  turnTimerSec: 30,
};

export const BUSINESS_META: GameMeta = {
  id: "business-cities",
  name: "Business",
  description:
    "Business Game 🇮🇳 (40-tile Indian Cities) & quick 28-tile Bankroll real-estate trading with buildings, Kismat & Community Chest.",
  minPlayers: 1,
  maxPlayers: 4,
  soloAllowed: true,
  implemented: true,
  howToPlay: {
    summary:
      "Bankrupt all opponents (or hit the configured Net Worth Goal) by collecting rent, building houses & hotels, and winning auctions.",
    steps: [
      "Business Game 🇮🇳: roll 2 dice (doubles roll again; 3 consecutive doubles send you to Jail!). Pass GO for +₹200 salary.",
      "Declining a property starts a live Cash Auction (starts at ₹10, min +₹1 bid). Own a full color group to build houses evenly up to a Hotel (32 houses · 12 hotels in bank).",
      "Need cash? Tap your owned properties to Mortgage (+50% value) or switch Rules Mode in Lobby to Quick Bankroll (28 tiles · 1 die).",
    ],
  },
  defaultSettings: { ...DEFAULT_BUSINESS_SETTINGS },
  settingsSchema: [
    {
      key: "rulesMode",
      label: "Rules Mode",
      type: "select",
      options: [
        { value: "monopoly", label: "Business Game 🇮🇳 (40 Tiles · 2 Dice · ₹)", description: "Full 40-tile Indian Cities board with 2 dice, houses/hotels, auctions, and ₹ currency." },
        { value: "bankroll_in", label: "Indian Bankroll 🇮🇳 (28 Tiles · 1 Die · ₹)", description: "Faster 28-tile Indian Cities board with 1 die and ₹ currency." },
        { value: "bankroll", label: "Quick Bankroll (28 Tiles · 1 Die · $)", description: "Fast 28-tile classic international board with 1 die and $ currency." },
      ],
    },
    {
      key: "netWorthGoal",
      label: "Win Condition / Goal",
      type: "select",
      options: [
        { value: "0", label: "Last Standing (Business Classic)" },
        { value: "3000", label: "$3,000 Net Worth (Quick)" },
        { value: "5000", label: "$5,000 Net Worth (Standard)" },
        { value: "7000", label: "$7,000 Net Worth (Long)" },
      ],
    },
    {
      key: "maxRounds",
      label: "Max Rounds",
      type: "select",
      options: [
        { value: "30", label: "30 Rounds" },
        { value: "50", label: "50 Rounds" },
        { value: "0", label: "Unlimited" },
      ],
    },
    {
      key: "botMode",
      label: "Computer Bot",
      type: "select",
      options: [
        { value: "auto", label: "Auto Bot in Solo (1P)" },
        { value: "1_bot", label: "Always Add 1 Bot (up to 4P)" },
        { value: "off", label: "Humans Only" },
      ],
    },
    {
      key: "turnTimerSec",
      label: "Turn Timer",
      type: "number",
      min: 15,
      max: 60,
      step: 5,
      unit: "s",
    },
  ],
};

interface BusinessServerContainer {
  engine: BusinessState;
  lastBotActedAt: number;
}

function buildResults(state: BusinessState): GameResultSummary {
  const boardTiles = getBoardTiles(state);
  const humansAndBots = state.playerOrder.map((id) => state.players[id]!);
  const sorted = [...humansAndBots].sort((a, b) => {
    if (a.playerId === state.winnerId) return -1;
    if (b.playerId === state.winnerId) return 1;
    if (a.bankrupt !== b.bankrupt) return a.bankrupt ? 1 : -1;
    return (
      calculateNetWorth(state, b.playerId) - calculateNetWorth(state, a.playerId) ||
      b.cash - a.cash
    );
  });

  const rankings: GameRankingEntry[] = sorted.map((p, idx) => {
    const nw = calculateNetWorth(state, p.playerId);
    const ownedCount = boardTiles.filter(
      (t) => state.properties[t.index]?.ownerId === p.playerId
    ).length;
    return {
      playerId: p.playerId,
      nickname: p.nickname,
      score: nw,
      rank: idx + 1,
      isWinner: p.playerId === state.winnerId || (idx === 0 && !p.bankrupt),
      stats: p.bankrupt
        ? "Bankrupt"
        : `Cash $${p.cash.toLocaleString()} • ${ownedCount} prop${ownedCount === 1 ? "" : "s"}`,
    };
  });

  const awards: AwardEntry[] = [];
  const mogul = sorted.find((p) => !p.bankrupt);
  if (mogul) {
    awards.push({
      title: "City Tycoon",
      playerId: mogul.playerId,
      playerName: mogul.nickname,
      detail: `$${calculateNetWorth(state, mogul.playerId).toLocaleString()} final net worth`,
    });
  }

  let topBuilder: { id: string; name: string; levels: number } | null = null;
  for (const p of humansAndBots) {
    if (p.bankrupt) continue;
    let lvls = 0;
    for (const prop of Object.values(state.properties)) {
      if (prop.ownerId === p.playerId) lvls += prop.level;
    }
    if (!topBuilder || lvls > topBuilder.levels) {
      topBuilder = { id: p.playerId, name: p.nickname, levels: lvls };
    }
  }
  if (topBuilder && topBuilder.levels > 0) {
    awards.push({
      title: "Master Architect",
      playerId: topBuilder.id,
      playerName: topBuilder.name,
      detail: `${topBuilder.levels} building level${topBuilder.levels === 1 ? "" : "s"}`,
    });
  }

  return {
    gameId: BUSINESS_META.id,
    rankings,
    awards,
    summaryNote: `${state.endReason ?? "Match Complete"} • Round ${state.roundNumber}`,
  };
}

function stepComputerBots(state: BusinessState, now: number): BusinessState | null {
  let next = state;
  const boardTiles = getBoardTiles(next);

  // Cash auction bidding for bots
  if (next.phase === "CASH_AUCTION" && next.cashAuction) {
    const auc = next.cashAuction;
    const tile = boardTiles[auc.tileIndex]!;
    for (const id of next.playerOrder) {
      const p = next.players[id]!;
      if (!p.isBot || p.bankrupt) continue;
      if (!auc.eligibleIds.includes(id) || auc.passedIds.includes(id)) continue;
      if (auc.highestBidderId === id) continue;
      const minBid = Math.max(10, auc.highestBid + 10);
      const maxWilling = Math.round(tile.price * 0.8);
      if (minBid <= maxWilling && p.cash - minBid >= 120) {
        next = applyAction(next, { type: "CASH_BID", playerId: id, amount: minBid }, now).state;
        return next;
      }
      next = applyAction(next, { type: "CASH_PASS", playerId: id }, now).state;
      return next;
    }
  }

  // Allow bots to bid if a trade auction is open and they haven't bid yet
  if (next.phase === "AUCTION_BID" && next.auction) {
    for (const id of next.playerOrder) {
      const p = next.players[id]!;
      if (!p.isBot || p.bankrupt || id === next.auction.initiatorId) continue;
      if (next.auction.proposals.some((pr) => pr.bidderId === id)) continue;
      const tradable = listTradableProperties(next, id);
      if (tradable.length === 0) continue;
      const offeredPrice =
        next.auction.offeredTileIndex !== null
          ? boardTiles[next.auction.offeredTileIndex]!.price
          : 0;
      const pick =
        tradable.find((idx) => boardTiles[idx]!.price <= offeredPrice * 1.15) ??
        tradable[0]!;
      next = applyAction(next, { type: "AUCTION_BID", playerId: id, tileIndex: pick }, now).state;
      return next;
    }
  }

  const activeId = getActivePlayerId(next);
  const bot = next.players[activeId];
  if (!bot || !bot.isBot || bot.bankrupt) return null;

  const chooseAction = (): BusinessAction | null => {
    switch (next.phase) {
      case "JAIL_DECISION":
        if (bot.jailCardIds.length > 0) return { type: "USE_JAIL_CARD", playerId: activeId };
        if (next.rulesMode === "monopoly") {
          if (bot.cash >= 250) return { type: "PAY_JAIL", playerId: activeId };
          return { type: "ROLL", playerId: activeId };
        }
        if (bot.cash >= 300) return { type: "PAY_JAIL", playerId: activeId };
        return { type: "WAIT_JAIL", playerId: activeId };

      case "ROLL": {
        for (const t of boardTiles) {
          if (
            canBuildOnTile(next, activeId, t.index).ok &&
            bot.cash - t.housePrice >= 120
          ) {
            return { type: "BUILD", playerId: activeId, tileIndex: t.index };
          }
        }
        return { type: "ROLL", playerId: activeId };
      }

      case "BUY_PROMPT": {
        if (next.pendingBuyTile === null) return { type: "SKIP_BUY", playerId: activeId };
        const price = boardTiles[next.pendingBuyTile]!.price;
        return bot.cash - price >= 50
          ? { type: "BUY", playerId: activeId }
          : { type: "SKIP_BUY", playerId: activeId };
      }

      case "CARD_POPUP":
        return { type: "ACK_CARD", playerId: activeId };

      case "AUCTION_SELECT": {
        const tradable = listTradableProperties(next, activeId).sort(
          (a, b) => boardTiles[a]!.price - boardTiles[b]!.price
        );
        if (tradable.length === 0) return { type: "AUCTION_CANCEL", playerId: activeId };
        return { type: "AUCTION_OFFER", playerId: activeId, tileIndex: tradable[0]! };
      }

      case "AUCTION_BID": {
        // Wait for the trading window timer to close so opponents have full time to contribute/edit tickets
        return null;
      }

      case "AUCTION_REVIEW": {
        if (!next.auction) return { type: "AUCTION_CANCEL", playerId: activeId };
        const offeredPrice =
          next.auction.offeredTileIndex !== null
            ? boardTiles[next.auction.offeredTileIndex]!.price
            : 0;
        const fair = [...next.auction.proposals]
          .filter((pr) => boardTiles[pr.tileIndex]!.price >= offeredPrice * 0.75)
          .sort((a, b) => boardTiles[b.tileIndex]!.price - boardTiles[a.tileIndex]!.price)[0];
        if (fair) {
          return { type: "AUCTION_ACCEPT", playerId: activeId, bidderId: fair.bidderId };
        }
        return { type: "AUCTION_CANCEL", playerId: activeId };
      }

      case "NEGATIVE_CASH": {
        for (const t of boardTiles) {
          if (canSellBuildingOnTile(next, activeId, t.index).ok) {
            return { type: "SELL_BUILDING", playerId: activeId, tileIndex: t.index };
          }
        }
        for (const t of boardTiles) {
          if (canMortgageTile(next, activeId, t.index).ok) {
            return { type: "MORTGAGE", playerId: activeId, tileIndex: t.index };
          }
        }
        for (const t of boardTiles) {
          if (canSellPropertyTile(next, activeId, t.index).ok) {
            return { type: "SELL_PROPERTY", playerId: activeId, tileIndex: t.index };
          }
        }
        return null;
      }

      case "POST_ACTION": {
        for (const t of boardTiles) {
          if (
            canBuildOnTile(next, activeId, t.index).ok &&
            bot.cash - t.housePrice >= 120
          ) {
            return { type: "BUILD", playerId: activeId, tileIndex: t.index };
          }
        }
        if (next.bonusRollPending) return { type: "ROLL", playerId: activeId };
        return { type: "END_TURN", playerId: activeId };
      }

      default:
        return null;
    }
  };

  const act = chooseAction();
  if (!act) return null;
  const res = applyAction(next, act, now);
  return res.error ? null : res.state;
}

const TileActionSchema = z.object({ tileIndex: z.number().int().min(0).max(39) });
const AcceptSchema = z.object({ bidderId: z.string().min(1) });
const SelectTargetSchema = z.object({ bidderId: z.string().min(1).nullable() });
const CashBidSchema = z.object({ amount: z.number().int().min(10).max(100000) });

export const businessServerModule: ServerGameModule<
  BusinessServerContainer,
  BusinessSettings
> = {
  meta: BUSINESS_META,
  settingsSchema: businessSettingsSchema,
  defaultSettings: DEFAULT_BUSINESS_SETTINGS,

  initGame(
    players: RoomPlayer[],
    settings: BusinessSettings,
    now: number
  ): BusinessServerContainer {
    const host = players.find((p) => p.isHost) ?? players[0]!;
    const participants: Array<{
      playerId: string;
      nickname: string;
      isBot?: boolean;
      avatarId?: string;
    }> = players
      .filter((p) => !p.spectator)
      .map((p) => ({
        playerId: p.id,
        nickname: p.nickname,
        isBot: false,
        avatarId: p.avatarId,
      }));

    if (participants.length > 1) {
      for (let i = participants.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [participants[i], participants[j]] = [participants[j]!, participants[i]!];
      }
    }

    const needBot =
      (settings.botMode === "auto" && participants.length === 1) ||
      (settings.botMode === "1_bot" && participants.length < 4);

    if (needBot) {
      participants.push({
        playerId: "bot_cpu_1",
        nickname: "MetroBot",
        isBot: true,
        avatarId: "pandaboss",
      });
    }

    return {
      engine: createInitialBusinessState(participants, settings, host.id, now),
      lastBotActedAt: now,
    };
  },

  handleEvent(
    container: BusinessServerContainer,
    playerId: string,
    eventType: string,
    payload: unknown,
    now: number
  ) {
    let action: BusinessAction;

    switch (eventType) {
      case "ROLL":
      case "BUY":
      case "SKIP_BUY":
      case "PAY_JAIL":
      case "USE_JAIL_CARD":
      case "WAIT_JAIL":
      case "CASH_PASS":
      case "OPEN_TRADE_BOX":
      case "AUCTION_REMOVE_OFFER":
      case "AUCTION_WITHDRAW_BID":
      case "AUCTION_PASS_BID":
      case "AUCTION_CANCEL":
      case "ACK_CARD":
      case "END_TURN":
      case "RESIGN":
        action = { type: eventType, playerId };
        break;
      case "AUCTION_SELECT_TARGET": {
        const parsed = SelectTargetSchema.safeParse(payload);
        if (!parsed.success) {
          return { state: container, changed: false, error: "Invalid target selection." };
        }
        action = { type: "AUCTION_SELECT_TARGET", playerId, bidderId: parsed.data.bidderId };
        break;
      }
      case "CASH_BID": {
        const parsed = CashBidSchema.safeParse(payload);
        if (!parsed.success) {
          return { state: container, changed: false, error: "Invalid cash bid amount." };
        }
        action = { type: "CASH_BID", playerId, amount: parsed.data.amount };
        break;
      }
      case "BUILD":
      case "SELL_BUILDING":
      case "SELL_PROPERTY":
      case "MORTGAGE":
      case "UNMORTGAGE":
      case "AUCTION_OFFER":
      case "AUCTION_BID": {
        const parsed = TileActionSchema.safeParse(payload);
        if (!parsed.success) {
          return { state: container, changed: false, error: "Invalid tile index." };
        }
        action = { type: eventType, playerId, tileIndex: parsed.data.tileIndex };
        break;
      }
      case "AUCTION_ACCEPT": {
        const parsed = AcceptSchema.safeParse(payload);
        if (!parsed.success) {
          return { state: container, changed: false, error: "Invalid bidder." };
        }
        action = { type: "AUCTION_ACCEPT", playerId, bidderId: parsed.data.bidderId };
        break;
      }
      default:
        return { state: container, changed: false, error: "Unknown game action." };
    }

    const res = applyAction(container.engine, action, now);
    if (res.error) {
      return { state: container, changed: false, error: res.error };
    }

    const nextContainer: BusinessServerContainer = {
      engine: res.state,
      lastBotActedAt: now,
    };

    if (res.state.phase === "GAME_OVER") {
      return {
        state: nextContainer,
        changed: true,
        finished: buildResults(res.state),
      };
    }

    return { state: nextContainer, changed: true };
  },

  onTick(container: BusinessServerContainer, now: number) {
    let eng = container.engine;
    let changed = false;

    // 1. Auto-step computer bot with natural pacing (wait for dice + visible token hops before acting)
    const minRollSettleMs = eng.phase === "CARD_POPUP" ? 4800 : 2800;
    const waitingForRollSettle = Boolean(eng.lastRoll && now - eng.lastRoll.at < minRollSettleMs);
    if (!waitingForRollSettle && now - container.lastBotActedAt >= 1000) {
      const botStepped = stepComputerBots(eng, now);
      if (botStepped) {
        eng = botStepped;
        changed = true;
        container = { engine: eng, lastBotActedAt: now };
        if (eng.phase === "GAME_OVER") {
          return {
            state: container,
            changed: true,
            finished: buildResults(eng),
          };
        }
      }
    }

    // 2. Enforce turn/auction deadline timeout
    if (eng.phase !== "GAME_OVER" && now >= eng.phaseDeadlineAt) {
      const res = applyAction(eng, { type: "TIMEOUT" }, now);
      eng = res.state;
      changed = true;
      container = { engine: eng, lastBotActedAt: now };
      if (eng.phase === "GAME_OVER") {
        return {
          state: container,
          changed: true,
          finished: buildResults(eng),
        };
      }
    }

    return { state: container, changed };
  },

  onPlayerDisconnect(container: BusinessServerContainer, playerId: string) {
    const p = container.engine.players[playerId];
    if (p) {
      p.connected = false;
      return { state: container, changed: true };
    }
    return { state: container, changed: false };
  },

  onPlayerReconnect(container: BusinessServerContainer, playerId: string) {
    const p = container.engine.players[playerId];
    if (p) {
      p.connected = true;
      return { state: container, changed: true };
    }
    return { state: container, changed: false };
  },

  viewFor(container: BusinessServerContainer, playerId: string) {
    const eng = container.engine;
    const boardTiles = getBoardTiles(eng);
    const activeId = getActivePlayerId(eng);
    const roundsLeft =
      eng.settings.maxRounds > 0
        ? Math.max(0, eng.settings.maxRounds - eng.roundNumber + 1)
        : null;

    const tiles = boardTiles.map((def) => {
      const prop = eng.properties[def.index]!;
      const buildCheck = canBuildOnTile(eng, playerId, def.index);
      const sellBCheck = canSellBuildingOnTile(eng, playerId, def.index);
      const sellPCheck = canSellPropertyTile(eng, playerId, def.index);
      const mortCheck = canMortgageTile(eng, playerId, def.index);
      const unmortCheck = canUnmortgageTile(eng, playerId, def.index);

      return {
        ...def,
        ownerId: prop.ownerId,
        ownerColor: prop.ownerId ? eng.players[prop.ownerId]?.tokenColor ?? null : null,
        ownerNickname: prop.ownerId ? eng.players[prop.ownerId]?.nickname ?? null : null,
        level: prop.level,
        mortgaged: Boolean(prop.mortgaged),
        mortgageValue: getMortgageValue(def.price),
        unmortgageCost: getUnmortgageCost(def.price),
        currentRent: computeTileRent(eng, def.index),
        ownsFullBlock:
          prop.ownerId && def.color
            ? playerOwnsFullBlock(eng, prop.ownerId, def.color)
            : false,
        canBuild: buildCheck.ok,
        buildBlockedReason: buildCheck.ok ? null : buildCheck.reason,
        canSellBuilding: sellBCheck.ok,
        sellBuildingBlockedReason: sellBCheck.ok ? null : sellBCheck.reason,
        canSellProperty: sellPCheck.ok,
        sellPropertyBlockedReason: sellPCheck.ok ? null : sellPCheck.reason,
        canMortgage: mortCheck.ok,
        mortgageBlockedReason: mortCheck.ok ? null : mortCheck.reason,
        canUnmortgage: unmortCheck.ok,
        unmortgageBlockedReason: unmortCheck.ok ? null : unmortCheck.reason,
        tradable: Boolean(prop.ownerId) && listTradableProperties(eng, prop.ownerId!).includes(def.index),
      };
    });

    const players = eng.playerOrder.map((id) => {
      const p = eng.players[id]!;
      return {
        playerId: p.playerId,
        nickname: p.nickname,
        isBot: p.isBot,
        avatarId: p.avatarId,
        tokenColor: p.tokenColor,
        position: p.position,
        cash: p.cash,
        netWorth: calculateNetWorth(eng, id),
        jailTurnsLeft: p.jailTurnsLeft,
        jailCardsCount: p.jailCardIds.length,
        bankrupt: p.bankrupt,
        connected: p.connected,
        isTurn: id === activeId,
      };
    });

    const selfTradableTiles = listTradableProperties(eng, playerId);
    const canOpenTradeBox =
      activeId === playerId &&
      eng.phase === "AUCTION_SELECT" &&
      Boolean(eng.auction) &&
      selfTradableTiles.length > 0 &&
      eng.playerOrder.some(
        (id) =>
          id !== playerId &&
          !eng.players[id]!.bankrupt &&
          listTradableProperties(eng, id).length > 0
      );

    return {
      rulesMode: eng.rulesMode,
      boardSize: eng.boardSize,
      jailBailCost:
        eng.rulesMode === "monopoly" ? MONOPOLY_ECONOMY.jailBailCost : 150,
      housesRemaining: eng.housesRemaining,
      hotelsRemaining: eng.hotelsRemaining,
      phase: eng.phase,
      hostId: eng.hostId,
      netWorthGoal: eng.settings.netWorthGoal,
      maxRounds: eng.settings.maxRounds,
      roundNumber: eng.roundNumber,
      roundsLeft,
      activePlayerId: activeId,
      bonusRollPending: eng.bonusRollPending,
      phaseDeadlineAt: eng.phaseDeadlineAt,
      turnTimerSec: eng.settings.turnTimerSec,
      lastRoll: eng.lastRoll,
      pendingBuyTile: eng.pendingBuyTile,
      pendingCard: eng.pendingCard,
      lastResolvedCard: eng.lastResolvedCard,
      lastRentPaid: eng.lastRentPaid,
      auction: eng.auction,
      cashAuction: eng.cashAuction,
      selfTradableTiles,
      canOpenTradeBox,
      tiles,
      players,
      feed: eng.feed,
      winnerId: eng.winnerId,
      endReason: eng.endReason,
    };
  },
};
