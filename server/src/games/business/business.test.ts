import { describe, expect, it } from "vitest";
import {
  BOARD_TILES,
  COLOR_BLOCKS,
  ECONOMY_CONFIG,
  LUCKY_CARDS,
} from "./config.js";
import {
  MONOPOLY_CHANCE_CARDS,
  MONOPOLY_CHEST_CARDS,
  MONOPOLY_COLOR_BLOCKS,
  MONOPOLY_TILES,
} from "./monopolyConfig.js";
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
} from "./engine.js";
import { businessServerModule } from "./index.js";
import type { BlockColor, BusinessSettings, BusinessState } from "./types.js";

const DEFAULT_SETTINGS: BusinessSettings = {
  netWorthGoal: 5000,
  maxRounds: 30,
  botMode: "off",
  turnTimerSec: 30,
};

function makeState(playerCount = 2, overrides?: Partial<BusinessSettings>): BusinessState {
  const players = Array.from({ length: playerCount }, (_, i) => ({
    playerId: `p${i + 1}`,
    nickname: `Player${i + 1}`,
  }));
  // Deterministic rng returning 0 preserves exact input seat ordering for tests
  let step = 0;
  const fixedRng = () => {
    step += 1;
    return 0.999; // Fisher-Yates stays in original order when floor(0.999*(i+1)) === i
  };
  return createInitialBusinessState(
    players,
    { ...DEFAULT_SETTINGS, ...overrides },
    "p1",
    10_000,
    fixedRng
  );
}

/** Rolls exact die face 1..6 by passing deterministic rng to applyAction. */
function rollDie(state: BusinessState, playerId: string, dieFace: number, now = 10_500) {
  const rngVal = (dieFace - 0.5) / 6;
  return applyAction(state, { type: "ROLL", playerId }, now, () => rngVal);
}

describe("Business Cities config & pure engine", () => {
  it("defines 28 board tiles, 8 color blocks, and all 32 Chance + Community Chest cards", () => {
    expect(BOARD_TILES).toHaveLength(28);
    expect(Object.keys(COLOR_BLOCKS)).toHaveLength(8);
    expect(LUCKY_CARDS).toHaveLength(32);
    expect(LUCKY_CARDS.filter((c) => c.deck === "Chance")).toHaveLength(16);
    expect(LUCKY_CARDS.filter((c) => c.deck === "Community Chest")).toHaveLength(16);

    // Check specific rent/house numbers from sections 3 & 4
    expect(BOARD_TILES[1]!.name).toBe("Rio");
    expect(BOARD_TILES[1]!.baseRent).toBe(10);
    expect(BOARD_TILES[1]!.housePrice).toBe(50);
    expect(BOARD_TILES[3]!.name).toBe("Bangkok"); // $130 -> 13 -> rounded nearest $5 = $15
    expect(BOARD_TILES[3]!.baseRent).toBe(15);
    expect(BOARD_TILES[27]!.name).toBe("New York");
    expect(BOARD_TILES[27]!.price).toBe(450);
    expect(BOARD_TILES[27]!.housePrice).toBe(225);
  });

  it("pays seat compensation, Start $200 salary, and grants unlimited bonus rolls on 6", () => {
    let state = makeState(4);
    expect(state.players.p1!.cash).toBe(1000);
    expect(state.players.p2!.cash).toBe(1050);
    expect(state.players.p3!.cash).toBe(1100);
    expect(state.players.p4!.cash).toBe(1150);

    // P1 rolls 6 -> Madrid ($150); skipping buy auto-returns to ROLL for bonus 6 roll!
    state = rollDie(state, "p1", 6).state;
    expect(state.players.p1!.position).toBe(6);
    expect(state.bonusRollPending).toBe(true);
    state = applyAction(state, { type: "SKIP_BUY", playerId: "p1" }).state;
    expect(state.phase).toBe("ROLL");
    expect(getActivePlayerId(state)).toBe("p1");

    // Can roll again because 6 was rolled!
    state = rollDie(state, "p1", 6).state;
    expect(state.players.p1!.position).toBe(12);
    expect(state.bonusRollPending).toBe(true);
    state = applyAction(state, { type: "SKIP_BUY", playerId: "p1" }).state;
    expect(state.phase).toBe("ROLL");

    // Pass Start from position 25 rolling 4 -> lands on Rio (1) and collects +$200
    state.players.p1!.position = 25;
    state.bonusRollPending = false;
    state.phase = "ROLL";
    const beforeCash = state.players.p1!.cash;
    state = rollDie(state, "p1", 4).state;
    expect(state.players.p1!.position).toBe(1);
    expect(state.players.p1!.cash).toBe(beforeCash + 200);
  });

  it("enforces Monopoly even-building, hotel upgrades, even-selling, rent multipliers & blocked property sales", () => {
    let state = makeState(2);
    state.players.p1!.cash = 3000;
    state.properties[1]!.ownerId = "p1"; // Rio ($100, baseRent 10, housePrice 50)
    expect(computeTileRent(state, 1)).toBe(10); // x1 without block
    expect(canBuildOnTile(state, "p1", 1).ok).toBe(false); // missing Delhi

    // Own full green block [1, 2]
    state.properties[2]!.ownerId = "p1";
    expect(computeTileRent(state, 1)).toBe(20); // x2 full block

    // Build House 1 on Rio -> allowed, Delhi still at 0
    state = applyAction(state, { type: "BUILD", playerId: "p1", tileIndex: 1 }).state;
    expect(state.properties[1]!.level).toBe(1);
    expect(computeTileRent(state, 1)).toBe(30); // x3 with 1 house

    // Even-building blocks Rio #2 while Delhi is at 0!
    expect(canBuildOnTile(state, "p1", 1).ok).toBe(false);
    // Selling Rio (price 100) or Delhi (block has buildings) is blocked!
    expect(canSellPropertyTile(state, "p1", 1).ok).toBe(false);
    expect(canSellPropertyTile(state, "p1", 2).ok).toBe(false);

    // Build evenly up to Hotel (level 5) on both
    for (let target = 1; target <= 5; target++) {
      if (state.properties[1]!.level < target) {
        state = applyAction(state, { type: "BUILD", playerId: "p1", tileIndex: 1 }).state;
      }
      if (state.properties[2]!.level < target) {
        state = applyAction(state, { type: "BUILD", playerId: "p1", tileIndex: 2 }).state;
      }
    }
    expect(state.properties[1]!.level).toBe(5);
    expect(state.properties[2]!.level).toBe(5);
    expect(computeTileRent(state, 1)).toBe(180); // x18 hotel rent
    expect(calculateNetWorth(state, "p1")).toBe(
      state.players.p1!.cash + 100 + 100 + 5 * 50 + 5 * 50
    );

    // Selling from lower-level blocks when mismatched is denied
    state = applyAction(state, { type: "SELL_BUILDING", playerId: "p1", tileIndex: 1 }).state;
    expect(state.properties[1]!.level).toBe(4); // Hotel turns back to 4 houses!
    expect(computeTileRent(state, 1)).toBe(140); // x14 4-house rent
    expect(canSellBuildingOnTile(state, "p1", 1).ok).toBe(false); // Delhi is level 5 > 4
    expect(canSellBuildingOnTile(state, "p1", 2).ok).toBe(true);
  });

  it("handles Public property rent scaling, Selling at 80%, and Auction +$100 bonus", () => {
    let state = makeState(2);
    state.properties[4]!.ownerId = "p2"; // Harbor
    state.properties[11]!.ownerId = "p2"; // Railway
    expect(computeTileRent(state, 4)).toBe(50); // $25 * 2 public properties

    state.properties[1]!.ownerId = "p1"; // Rio ($100)
    const beforeSell = state.players.p1!.cash;
    state = applyAction(state, { type: "SELL_PROPERTY", playerId: "p1", tileIndex: 1 }).state;
    expect(state.properties[1]!.ownerId).toBeNull();
    expect(state.players.p1!.cash).toBe(beforeSell + 80); // 80% of 100

    // Auction tile trade with +$100 bonus each
    state.properties[1]!.ownerId = "p1";
    state.properties[4]!.ownerId = "p2";
    state.players.p1!.position = 18;
    const p1CashBefore = state.players.p1!.cash;
    const p2CashBefore = state.players.p2!.cash;
    state = rollDie(state, "p1", 3).state; // 18 + 3 = 21 Auction
    expect(state.phase).toBe("AUCTION_SELECT");

    state = applyAction(state, { type: "AUCTION_OFFER", playerId: "p1", tileIndex: 1 }).state;
    expect(state.phase).toBe("AUCTION_BID");

    state = applyAction(state, { type: "AUCTION_BID", playerId: "p2", tileIndex: 4 }).state;
    state = applyAction(state, { type: "AUCTION_ACCEPT", playerId: "p1", bidderId: "p2" }).state;

    expect(state.properties[1]!.ownerId).toBe("p2");
    expect(state.properties[4]!.ownerId).toBe("p1");
    expect(state.players.p1!.cash).toBe(p1CashBefore + 100);
    expect(state.players.p2!.cash).toBe(p2CashBefore + 100);
  });

  it("handles Jail (3-turn skip, $150 bail, Get Out of Jail Free kept out of deck) and rent while jailed", () => {
    let state = makeState(2);
    state.properties[1]!.ownerId = "p1";
    // Land on Jail (tile 14) from 10 with roll 4
    state.players.p1!.position = 10;
    state = rollDie(state, "p1", 4).state;
    expect(state.players.p1!.jailTurnsLeft).toBe(3);
    expect(getActivePlayerId(state)).toBe("p2"); // Turn ended immediately

    // P2 lands on P1's Rio while P1 is jailed -> P1 still collects rent and turn advances to P1!
    const p1CashBefore = state.players.p1!.cash;
    state = rollDie(state, "p2", 1).state;
    expect(state.players.p1!.cash).toBe(p1CashBefore + 10);

    // P1 now at JAIL_DECISION; give P1 a Get Out of Jail Free card removed from deck
    state.deck = state.deck.filter((id) => id !== "ch-16");
    state.players.p1!.jailCardIds.push("ch-16");
    state.heldJailCards["ch-16"] = "p1";
    expect(state.phase).toBe("JAIL_DECISION");

    state = applyAction(state, { type: "USE_JAIL_CARD", playerId: "p1" }).state;
    expect(state.phase).toBe("ROLL");
    expect(state.players.p1!.jailTurnsLeft).toBe(0);
    expect(state.discardPile).toContain("ch-16");
  });

  it("resolves all 32 Lucky cards cleanly including nearest, go back 3 (no salary), each player, repairs, and reshuffling", () => {
    // Test every single card effect sequentially without crashing
    for (const card of LUCKY_CARDS) {
      let s = makeState(3, { netWorthGoal: 7000 });
      s.players.p1!.position = 7;
      s.properties[1]!.ownerId = "p1";
      s.properties[2]!.ownerId = "p1";
      s.properties[1]!.level = 2;
      s.properties[2]!.level = 5;
      s.pendingCard = {
        cardId: card.id,
        drawerId: "p1",
        deck: card.deck,
        text: card.text,
      };
      s.phase = "CARD_POPUP";
      const cashBefore = s.players.p1!.cash;
      const res = applyAction(s, { type: "ACK_CARD", playerId: "p1" }, 11_000, () => 0.4);
      expect(res.error).toBeUndefined();

      if (card.id === "ch-9") {
        // Go back 3 spaces from 7 -> tile 4 (Harbor), no salary
        expect(res.state.players.p1!.position).toBe(4);
        expect(res.state.players.p1!.cash).toBe(cashBefore);
      } else if (card.id === "ch-14") {
        // 2 houses * $25 + 1 hotel * $100 = $150 repair
        expect(res.state.players.p1!.cash).toBe(cashBefore - 150);
      } else if (card.id === "cc-14") {
        // 2 houses * $40 + 1 hotel * $115 = $195 repair
        expect(res.state.players.p1!.cash).toBe(cashBefore - 195);
      } else if (card.id === "ch-13") {
        expect(res.state.players.p1!.cash).toBe(cashBefore - 100);
        expect(res.state.players.p2!.cash).toBe(1050 + 50);
      } else if (card.id === "cc-6") {
        expect(res.state.players.p1!.cash).toBe(cashBefore + 20);
        expect(res.state.players.p2!.cash).toBe(1050 - 10);
      }
    }

    // Deck exhaustion reshuffles discardPile cleanly
    let deckState = makeState(2);
    deckState.deck = [];
    deckState.discardPile = ["ch-10", "cc-2", "cc-3"];
    deckState.players.p1!.position = 5;
    const afterChance = rollDie(deckState, "p1", 2).state; // 5 + 2 = 7 Lucky Card
    expect(afterChance.phase).toBe("CARD_POPUP");
    expect(afterChance.deck.length + afterChance.discardPile.length + 1).toBe(3);
  });

  it("simulates full random 2-player & 4-player games preserving all invariants until end condition", () => {
    for (const playerCount of [2, 4]) {
      let seed = 1337 * playerCount;
      const rng = () => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 4294967296;
      };

      let state = createInitialBusinessState(
        Array.from({ length: playerCount }, (_, i) => ({
          playerId: `p${i + 1}`,
          nickname: `Sim${i + 1}`,
        })),
        {
          netWorthGoal: 3000,
          maxRounds: 30,
          botMode: "off",
          turnTimerSec: 30,
        },
        "p1",
        1000,
        rng
      );

      for (let step = 0; step < 800 && state.phase !== "GAME_OVER"; step++) {
        const now = 2000 + step * 500;
        const activeId = getActivePlayerId(state);
        const active = state.players[activeId]!;

        if (state.phase === "JAIL_DECISION") {
          state = applyAction(
            state,
            active.cash >= 250
              ? { type: "PAY_JAIL", playerId: activeId }
              : { type: "WAIT_JAIL", playerId: activeId },
            now,
            rng
          ).state;
        } else if (state.phase === "ROLL") {
          let built = false;
          for (const t of BOARD_TILES) {
            if (canBuildOnTile(state, activeId, t.index).ok && active.cash >= t.housePrice + 100) {
              state = applyAction(
                state,
                { type: "BUILD", playerId: activeId, tileIndex: t.index },
                now,
                rng
              ).state;
              built = true;
              break;
            }
          }
          if (!built && state.phase !== "GAME_OVER") {
            state = applyAction(state, { type: "ROLL", playerId: activeId }, now, rng).state;
          }
        } else if (state.phase === "BUY_PROMPT") {
          state = applyAction(
            state,
            { type: rng() < 0.75 ? "BUY" : "SKIP_BUY", playerId: activeId },
            now,
            rng
          ).state;
        } else if (state.phase === "CARD_POPUP") {
          state = applyAction(state, { type: "ACK_CARD", playerId: activeId }, now, rng).state;
        } else if (state.phase === "AUCTION_SELECT" || state.phase === "AUCTION_BID") {
          state = applyAction(state, { type: "AUCTION_CANCEL", playerId: activeId }, now, rng).state;
        } else if (state.phase === "NEGATIVE_CASH") {
          let acted = false;
          for (const t of BOARD_TILES) {
            if (canSellBuildingOnTile(state, activeId, t.index).ok) {
              state = applyAction(
                state,
                { type: "SELL_BUILDING", playerId: activeId, tileIndex: t.index },
                now,
                rng
              ).state;
              acted = true;
              break;
            }
          }
          if (!acted) {
            for (const t of BOARD_TILES) {
              if (canSellPropertyTile(state, activeId, t.index).ok) {
                state = applyAction(
                  state,
                  { type: "SELL_PROPERTY", playerId: activeId, tileIndex: t.index },
                  now,
                  rng
                ).state;
                acted = true;
                break;
              }
            }
          }
          if (!acted) {
            state = applyAction(state, { type: "TIMEOUT" }, now, rng).state;
          }
        } else if (state.phase === "POST_ACTION") {
          for (const t of BOARD_TILES) {
            if (canBuildOnTile(state, activeId, t.index).ok && active.cash >= t.housePrice + 100) {
              state = applyAction(
                state,
                { type: "BUILD", playerId: activeId, tileIndex: t.index },
                now,
                rng
              ).state;
              break;
            }
          }
          if (state.phase !== "GAME_OVER") {
            state = applyAction(
              state,
              { type: state.bonusRollPending ? "ROLL" : "END_TURN", playerId: activeId },
              now,
              rng
            ).state;
          }
        }

        // Check invariants every single step!
        const sumCash = Object.values(state.players).reduce((acc, p) => acc + p.cash, 0);
        expect(sumCash).toBe(state.bankNetIssued);

        for (const p of Object.values(state.players)) {
          if (p.bankrupt) {
            const ownedByBankrupt = Object.values(state.properties).filter(
              (pr) => pr.ownerId === p.playerId
            );
            expect(ownedByBankrupt).toHaveLength(0);
          }
        }

        for (const color of Object.keys(COLOR_BLOCKS) as BlockColor[]) {
          const indices = COLOR_BLOCKS[color] ?? [];
          if (indices.length === 0) continue;
          const levels = indices.map((idx) => state.properties[idx]!.level);
          expect(Math.max(...levels) - Math.min(...levels)).toBeLessThanOrEqual(1);
        }
      }

      expect(state.phase).toBe("GAME_OVER");
      expect(state.winnerId).toBeTruthy();
    }
  });

  it("supports Solo Play vs Computer Bot via ServerGameModule", () => {
    const now = 50_000;
    let container = businessServerModule.initGame(
      [
        {
          id: "human1",
          nickname: "SoloAsh",
          initials: "SA",
          isHost: true,
          connected: true,
          ready: true,
          spectator: false,
          joinedAt: 1000,
          disconnectedAt: null,
        },
      ],
      businessServerModule.defaultSettings,
      now
    );
    expect(container.engine.playerOrder).toHaveLength(2);
    expect(Object.values(container.engine.players).some((p) => p.isBot)).toBe(true);
    expect(ECONOMY_CONFIG.boardLength).toBe(28);
    expect(container.engine.boardSize).toBe(40);
  });
});

describe("Classic Monopoly Mode (40 tiles, 2 dice)", () => {
  function makeMonopolyState(playerCount = 3, overrides?: Partial<BusinessSettings>) {
    return makeState(playerCount, {
      rulesMode: "monopoly",
      netWorthGoal: 0,
      maxRounds: 50,
      ...overrides,
    });
  }

  it("initializes 40 tiles, $1500 starting cash, and separate 16-card Chance/Chest decks", () => {
    const s = makeMonopolyState(4);
    expect(s.rulesMode).toBe("monopoly");
    expect(s.boardSize).toBe(40);
    expect(MONOPOLY_TILES).toHaveLength(40);
    expect(Object.keys(s.properties)).toHaveLength(40);
    expect(s.chanceDeck).toHaveLength(MONOPOLY_CHANCE_CARDS.length);
    expect(s.chestDeck).toHaveLength(MONOPOLY_CHEST_CARDS.length);
    for (const id of s.playerOrder) {
      expect(s.players[id]!.cash).toBe(1500);
    }
  });

  it("rolls 2 dice, grants doubles bonus roll, and sends to Jail on 3rd consecutive doubles", () => {
    let s = makeMonopolyState(2);
    // rng returning 0.2 -> face 2 (doubles 2+2 = 4 -> Income Tax, then another 2+2 -> Vermont, then 3rd doubles -> Jail)
    const doublesRng = () => 0.2;
    s = applyAction(s, { type: "ROLL", playerId: "p1" }, 10_000, doublesRng).state;
    expect(s.lastRoll?.dice).toEqual([2, 2]);
    expect(s.lastRoll?.isDoubles).toBe(true);
    expect(s.bonusRollPending).toBe(true);
    expect(s.players.p1!.position).toBe(4); // Income Tax
    expect(s.players.p1!.cash).toBe(1300); // -$200 Income Tax
    expect(getActivePlayerId(s)).toBe("p1");

    // 2nd doubles: move to tile 8 (Vermont Ave), decline buy -> cash auction -> both pass
    s = applyAction(s, { type: "ROLL", playerId: "p1" }, 11_000, doublesRng).state;
    expect(s.players.p1!.position).toBe(8);
    expect(s.phase).toBe("BUY_PROMPT");
    s = applyAction(s, { type: "SKIP_BUY", playerId: "p1" }, 12_000, doublesRng).state;
    expect(s.phase).toBe("CASH_AUCTION");
    s = applyAction(s, { type: "CASH_PASS", playerId: "p1" }, 12_100).state;
    s = applyAction(s, { type: "CASH_PASS", playerId: "p2" }, 12_200).state;
    expect(s.phase).toBe("ROLL");
    expect(getActivePlayerId(s)).toBe("p1");
    expect(s.consecutiveDoubles).toBe(2);

    // 3rd consecutive doubles -> straight to Jail (tile 10), turn advances to p2
    s = applyAction(s, { type: "ROLL", playerId: "p1" }, 13_000, doublesRng).state;
    expect(s.players.p1!.position).toBe(10);
    expect(s.players.p1!.jailTurnsLeft).toBe(3);
    expect(getActivePlayerId(s)).toBe("p2");
  });

  it("handles Monopoly Jail escape on doubles vs $150 bail / 3-turn skip", () => {
    let s = makeMonopolyState(2);
    s.players.p1!.jailTurnsLeft = 3;
    s.players.p1!.position = 10;
    s.phase = "JAIL_DECISION";

    // Turn 1: non-doubles (1 + 2)
    let flip = 0;
    const nonDoubles = () => (flip++ % 2 === 0 ? 0.0 : 0.3);
    s = applyAction(s, { type: "ROLL", playerId: "p1" }, 10_000, nonDoubles).state;
    expect(s.players.p1!.jailTurnsLeft).toBe(2);
    expect(getActivePlayerId(s)).toBe("p2");

    // Back to p1 with doubles -> breaks free and lands on tile 10 + 4 = 14 (Virginia Ave)
    s.activeTurnIndex = 0;
    s.phase = "JAIL_DECISION";
    s = applyAction(s, { type: "ROLL", playerId: "p1" }, 11_000, () => 0.2).state; // 2+2
    expect(s.players.p1!.jailTurnsLeft).toBe(0);
    expect(s.players.p1!.position).toBe(14);
    expect(s.bonusRollPending).toBe(false);
    expect(s.players.p1!.cash).toBe(1500);
  });

  it("calculates Stations, Utilities (4x/10x), Full-Block 2x, House/Hotel rents, and Mortgaging", () => {
    let s = makeMonopolyState(2);
    // Give p1 Reading RR (5) + Pennsylvania RR (15) -> 2 stations = $50 rent
    s.properties[5]!.ownerId = "p1";
    expect(computeTileRent(s, 5)).toBe(25);
    s.properties[15]!.ownerId = "p1";
    expect(computeTileRent(s, 5)).toBe(50);

    // Utilities: Electric Co (12) + Water Works (28)
    s.properties[12]!.ownerId = "p1";
    expect(computeTileRent(s, 12, 8)).toBe(32); // 4 * 8
    s.properties[28]!.ownerId = "p1";
    expect(computeTileRent(s, 12, 8)).toBe(80); // 10 * 8

    // Dark Blue block (Park Place 37 + Boardwalk 39): base $50 -> monopoly 2x $100 -> 1H $200 -> Hotel $2000
    s.properties[37]!.ownerId = "p1";
    expect(computeTileRent(s, 39)).toBe(0);
    s.properties[39]!.ownerId = "p1";
    expect(computeTileRent(s, 39)).toBe(100);
    s.properties[39]!.level = 5;
    expect(computeTileRent(s, 39)).toBe(2000);
    s.properties[39]!.level = 0;

    // Mortgage Park Place -> +$175, rent $0, cannot build in block while mortgaged, unmortgage costs $193 ($175 * 1.1 rounded up)
    expect(canMortgageTile(s, "p1", 37).ok).toBe(true);
    s = applyAction(s, { type: "MORTGAGE", playerId: "p1", tileIndex: 37 }, 10_000).state;
    expect(s.properties[37]!.mortgaged).toBe(true);
    expect(s.players.p1!.cash).toBe(1500 + 175);
    expect(computeTileRent(s, 37)).toBe(0);
    expect(canBuildOnTile(s, "p1", 39).ok).toBe(false);

    expect(canUnmortgageTile(s, "p1", 37).ok).toBe(true);
    s = applyAction(s, { type: "UNMORTGAGE", playerId: "p1", tileIndex: 37 }, 11_000).state;
    expect(s.properties[37]!.mortgaged).toBe(false);
    expect(s.players.p1!.cash).toBe(1500 + 175 - 193);
  });

  it("opens cash auction when skipping buy and awards to highest bidder", () => {
    let s = makeMonopolyState(3);
    // p1 lands on Oriental Ave (6, price $100) by rolling 3+3=6 -> skip -> auction
    s = applyAction(s, { type: "ROLL", playerId: "p1" }, 10_000, () => 0.4).state; // floor(0.4*6)+1 = 3 -> 3+3=6
    expect(s.phase).toBe("BUY_PROMPT");
    s = applyAction(s, { type: "SKIP_BUY", playerId: "p1" }, 11_000).state;
    expect(s.phase).toBe("CASH_AUCTION");
    expect(s.cashAuction?.tileIndex).toBe(6);

    s = applyAction(s, { type: "CASH_BID", playerId: "p2", amount: 75 }, 11_500).state;
    expect(s.cashAuction?.highestBid).toBe(75);
    s = applyAction(s, { type: "CASH_PASS", playerId: "p1" }, 11_600).state;
    s = applyAction(s, { type: "CASH_PASS", playerId: "p3" }, 11_700).state;

    expect(s.properties[6]!.ownerId).toBe("p2");
    expect(s.players.p2!.cash).toBe(1500 - 75);
    expect(s.phase).not.toBe("CASH_AUCTION");
  });

  it("maintains strict invariants across full 4-player Classic Monopoly random simulation", () => {
    let seed = 987654321;
    const rng = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    let s = createInitialBusinessState(
      [
        { playerId: "p1", nickname: "Alice" },
        { playerId: "p2", nickname: "Bob" },
        { playerId: "p3", nickname: "Cara" },
        { playerId: "p4", nickname: "Dan" },
      ],
      { rulesMode: "monopoly", netWorthGoal: 0, maxRounds: 50, botMode: "off", turnTimerSec: 30 },
      "p1",
      100_000,
      rng
    );

    let steps = 0;
    let now = 100_000;
    while (s.phase !== "GAME_OVER" && steps < 1800) {
      steps += 1;
      now += 200;
      const activeId = getActivePlayerId(s);
      const active = s.players[activeId]!;

      if (s.phase === "JAIL_DECISION") {
        s = applyAction(
          s,
          { type: active.cash >= 250 ? "PAY_JAIL" : "ROLL", playerId: activeId },
          now,
          rng
        ).state;
      } else if (s.phase === "ROLL") {
        for (const t of MONOPOLY_TILES) {
          if (canBuildOnTile(s, activeId, t.index).ok && active.cash >= t.housePrice + 150) {
            s = applyAction(s, { type: "BUILD", playerId: activeId, tileIndex: t.index }, now, rng).state;
            break;
          }
        }
        s = applyAction(s, { type: "ROLL", playerId: activeId }, now, rng).state;
      } else if (s.phase === "BUY_PROMPT") {
        const price = MONOPOLY_TILES[s.pendingBuyTile!]!.price;
        s = applyAction(
          s,
          { type: active.cash - price >= 60 ? "BUY" : "SKIP_BUY", playerId: activeId },
          now,
          rng
        ).state;
      } else if (s.phase === "CASH_AUCTION" && s.cashAuction) {
        for (const pid of s.cashAuction.eligibleIds) {
          if (!s.cashAuction?.passedIds.includes(pid) && s.cashAuction?.highestBidderId !== pid) {
            s = applyAction(s, { type: "CASH_PASS", playerId: pid }, now, rng).state;
            break;
          }
        }
      } else if (s.phase === "CARD_POPUP") {
        s = applyAction(s, { type: "ACK_CARD", playerId: activeId }, now, rng).state;
      } else if (s.phase === "NEGATIVE_CASH") {
        let acted = false;
        for (const t of MONOPOLY_TILES) {
          if (canSellBuildingOnTile(s, activeId, t.index).ok) {
            s = applyAction(s, { type: "SELL_BUILDING", playerId: activeId, tileIndex: t.index }, now, rng).state;
            acted = true;
            break;
          }
        }
        if (!acted) {
          for (const t of MONOPOLY_TILES) {
            if (canMortgageTile(s, activeId, t.index).ok) {
              s = applyAction(s, { type: "MORTGAGE", playerId: activeId, tileIndex: t.index }, now, rng).state;
              acted = true;
              break;
            }
          }
        }
        if (!acted) {
          s = applyAction(s, { type: "TIMEOUT" }, now, rng).state;
        }
      } else {
        s = applyAction(s, { type: "END_TURN", playerId: activeId }, now, rng).state;
      }

      const sumCash = Object.values(s.players).reduce((acc, p) => acc + p.cash, 0);
      expect(sumCash).toBe(s.bankNetIssued);

      for (const p of Object.values(s.players)) {
        if (p.bankrupt) {
          const ownedByBankrupt = Object.values(s.properties).filter(
            (pr) => pr.ownerId === p.playerId
          );
          expect(ownedByBankrupt).toHaveLength(0);
        }
      }

      for (const color of Object.keys(MONOPOLY_COLOR_BLOCKS) as BlockColor[]) {
        const indices = MONOPOLY_COLOR_BLOCKS[color];
        if (!indices) continue;
        const levels = indices.map((idx) => s.properties[idx]!.level);
        expect(Math.max(...levels) - Math.min(...levels)).toBeLessThanOrEqual(1);
      }
    }

    expect(s.phase).toBe("GAME_OVER");
    expect(s.winnerId).toBeTruthy();
  });

  it("rejects mid-turn trading and runs exclusive Auction-tile Interactive Box-Based Ticket Trading lifecycle", () => {
    let s = makeState(3);
    s.properties[1]!.ownerId = "p1"; // Rio $100
    s.properties[3]!.ownerId = "p2"; // Bangkok $130
    s.properties[5]!.ownerId = "p2"; // Cairo $150
    s.properties[8]!.ownerId = "p3"; // Jakarta $170

    // Anytime trade outside Auction tile is rejected
    const blocked = applyAction(s, { type: "OPEN_TRADE_BOX", playerId: "p1" }, 10_000);
    expect(blocked.error).toContain("Auction");

    // Land on Bankroll Auction tile (21) by rolling 3 from tile 18
    s.players.p1!.position = 18;
    s = rollDie(s, "p1", 3, 10_000).state;
    expect(s.phase).toBe("AUCTION_SELECT");
    expect(s.auction?.origin).toBe("tile");

    // Initiator opens box and places Rio (#1) -> starts synchronized 15s countdown (AUCTION_BID)
    s = applyAction(s, { type: "OPEN_TRADE_BOX", playerId: "p1" }, 10_200).state;
    expect(s.auction?.tradeBoxOpen).toBe(true);
    s = applyAction(s, { type: "AUCTION_OFFER", playerId: "p1", tileIndex: 1 }, 11_000).state;
    expect(s.phase).toBe("AUCTION_BID");
    expect(s.auction?.offeredTileIndex).toBe(1);
    expect(s.auction?.offerDeadlineAt).toBe(26_000);

    // Non-owner rejected; initiator cannot bid on own box
    expect(
      applyAction(s, { type: "AUCTION_BID", playerId: "p1", tileIndex: 3 }, 12_000).error
    ).toBeTruthy();
    expect(
      applyAction(s, { type: "AUCTION_BID", playerId: "p3", tileIndex: 3 }, 12_000).error
    ).toBeTruthy();

    // Multiple opponents contribute; p2 contributes 3 then replaces with 5; p3 contributes 8 then withdraws
    s = applyAction(s, { type: "AUCTION_BID", playerId: "p2", tileIndex: 3 }, 12_000).state;
    s = applyAction(s, { type: "AUCTION_BID", playerId: "p3", tileIndex: 8 }, 12_500).state;
    expect(s.auction?.proposals).toHaveLength(2);

    s = applyAction(s, { type: "AUCTION_BID", playerId: "p2", tileIndex: 5 }, 13_000).state;
    expect(s.auction?.proposals.find((p) => p.bidderId === "p2")?.tileIndex).toBe(5);

    s = applyAction(s, { type: "AUCTION_WITHDRAW_BID", playerId: "p3" }, 13_500).state;
    expect(s.auction?.proposals).toHaveLength(1);

    // p3 contributes 8 again; bidding after deadline rejected
    s = applyAction(s, { type: "AUCTION_BID", playerId: "p3", tileIndex: 8 }, 14_000).state;
    expect(
      applyAction(s, { type: "AUCTION_BID", playerId: "p2", tileIndex: 3 }, 27_000).error
    ).toBeTruthy();

    // Timer hits zero -> transitions to AUCTION_REVIEW keeping all proposals visible!
    s = applyAction(s, { type: "TIMEOUT" }, 26_000).state;
    expect(s.phase).toBe("AUCTION_REVIEW");
    expect(s.auction?.proposals).toHaveLength(2);

    // Original player highlights p3's Jakarta (#8), then confirms swap (+$100 bonus each on Auction!)
    s = applyAction(
      s,
      { type: "AUCTION_SELECT_TARGET", playerId: "p1", bidderId: "p3" },
      27_000
    ).state;
    expect(s.auction?.selectedBidderId).toBe("p3");

    const p1CashBefore = s.players.p1!.cash;
    const p3CashBefore = s.players.p3!.cash;
    const confirmed = applyAction(
      s,
      { type: "AUCTION_ACCEPT", playerId: "p1", bidderId: "p3" },
      28_000
    );
    s = confirmed.state;
    expect(confirmed.error).toBeUndefined();
    expect(s.properties[1]!.ownerId).toBe("p3");
    expect(s.properties[8]!.ownerId).toBe("p1");
    expect(s.players.p1!.cash).toBe(p1CashBefore + 100);
    expect(s.players.p3!.cash).toBe(p3CashBefore + 100);
    expect(s.phase).toBe("ROLL");
    expect(getActivePlayerId(s)).toBe("p2");
    expect(s.auction).toBeNull();

    // Duplicate confirm is rejected cleanly
    expect(
      applyAction(s, { type: "AUCTION_ACCEPT", playerId: "p1", bidderId: "p3" }, 28_100).error
    ).toBeTruthy();
  });

  it("allows initiator to retrieve offered ticket when no opponents trade", () => {
    let s = makeState(2);
    s.properties[1]!.ownerId = "p1";
    s.properties[3]!.ownerId = "p2";
    s.players.p1!.position = 18;
    s = rollDie(s, "p1", 3, 10_000).state;
    expect(s.phase).toBe("AUCTION_SELECT");

    s = applyAction(s, { type: "OPEN_TRADE_BOX", playerId: "p1" }, 10_200).state;
    s = applyAction(s, { type: "AUCTION_OFFER", playerId: "p1", tileIndex: 1 }, 11_000).state;
    s = applyAction(s, { type: "TIMEOUT" }, 26_000).state;
    expect(s.phase).toBe("AUCTION_REVIEW");
    expect(s.auction?.proposals).toHaveLength(0);

    // Retrieve ticket returns cleanly to AUCTION_SELECT (empty box) and cancel advances turn to p2
    s = applyAction(s, { type: "AUCTION_REMOVE_OFFER", playerId: "p1" }, 27_000).state;
    expect(s.phase).toBe("AUCTION_SELECT");
    expect(s.auction?.offeredTileIndex).toBeNull();
    expect(s.properties[1]!.ownerId).toBe("p1");

    s = applyAction(s, { type: "AUCTION_CANCEL", playerId: "p1" }, 28_000).state;
    expect(s.phase).toBe("ROLL");
    expect(getActivePlayerId(s)).toBe("p2");
    expect(s.auction).toBeNull();
  });

  it("tracks opponent PASS decisions and closes trading window early if every opponent passes", () => {
    let s = makeState(3);
    s.properties[1]!.ownerId = "p1";
    s.properties[3]!.ownerId = "p2";
    s.properties[8]!.ownerId = "p3";
    s.players.p1!.position = 18;
    s = rollDie(s, "p1", 3, 10_000).state;

    s = applyAction(s, { type: "OPEN_TRADE_BOX", playerId: "p1" }, 10_200).state;
    s = applyAction(s, { type: "AUCTION_OFFER", playerId: "p1", tileIndex: 1 }, 11_000).state;
    s = applyAction(s, { type: "AUCTION_PASS_BID", playerId: "p2" }, 12_000).state;
    expect(s.phase).toBe("AUCTION_BID");
    expect(s.auction?.passedBidderIds).toContain("p2");

    // Second (last) opponent passes -> window closes directly to AUCTION_REVIEW
    s = applyAction(s, { type: "AUCTION_PASS_BID", playerId: "p3" }, 12_500).state;
    expect(s.phase).toBe("AUCTION_REVIEW");
    expect(s.auction?.passedBidderIds).toEqual(["p2", "p3"]);
  });

  it("automatically skips Bankroll Jail turn when player has no money to pay bail", () => {
    let s = makeState(2);
    s.players.p2!.position = 14;
    s.players.p2!.jailTurnsLeft = 2;
    s.players.p2!.cash = 40; // Below $150 bail, and owns Rio so netWorth > 0
    s.properties[1]!.ownerId = "p2";

    // P1 skips buying Rio? No, P1 lands on Rio and buys, advancing turn past P2 directly back to P1!
    s.players.p1!.position = 19; // Beijing owned by no one; roll 3 -> 22? No, land on Start or Jail!
    // Roll 5 from 23 -> tile 0 (Start) -> ends P1's turn and evaluates P2!
    s.players.p1!.position = 23;
    s = rollDie(s, "p1", 5, 10_000).state;

    // P2 should have been auto-skipped (jailTurnsLeft 2 -> 1), and active turn wraps back to P1!
    expect(s.players.p2!.jailTurnsLeft).toBe(1);
    expect(getActivePlayerId(s)).toBe("p1");
    expect(s.phase).toBe("ROLL");
    expect(s.feed[0]!.text).toContain("skipped automatically");
  });

  it("automatically passes broke players in Monopoly Cash Auction so auction finishes cleanly", () => {
    let s = makeMonopolyState(2);
    s.players.p1!.cash = 5; // Below $10 minimum bid
    s.players.p2!.cash = 5;
    // Both have < $10, so skipping Oriental (tile 6, $100) opens & auto-closes auction with no bids!
    s.players.p1!.position = 5;
    s.phase = "BUY_PROMPT";
    s.pendingBuyTile = 6;
    const res = applyAction(s, { type: "SKIP_BUY", playerId: "p1" }, 10_000);
    s = res.state;
    expect(s.phase).toBe("ROLL");
    expect(getActivePlayerId(s)).toBe("p2");
    expect(s.cashAuction).toBeNull();
  });

  it("auto-advances CARD_POPUP without timeout penalty and records lastResolvedCard with exact reward", () => {
    let s = makeState(2);
    s.deck = ["ch-10"]; // Bank pays you a dividend of $50
    s.players.p1!.position = 5;
    const cashBefore = s.players.p1!.cash;

    // Land on tile 7 (Lucky Card ?)
    s = rollDie(s, "p1", 2, 10_000).state;
    expect(s.phase).toBe("CARD_POPUP");
    expect(s.phaseDeadlineAt).toBe(21_000);
    expect(s.pendingCard?.rewardLabel).toBe("Reward: +$50");
    expect(s.pendingCard?.outcomeTone).toBe("gain");

    // Auto-continue timer (TIMEOUT) resolves the card cleanly and NEVER penalizes consecutiveTimeouts
    s = applyAction(s, { type: "TIMEOUT" }, 21_100).state;
    expect(s.phase).toBe("ROLL");
    expect(getActivePlayerId(s)).toBe("p2");
    expect(s.players.p1!.consecutiveTimeouts).toBe(0);
    expect(s.players.p1!.cash).toBe(cashBefore + 50);
    expect(s.lastResolvedCard).toMatchObject({
      cardId: "ch-10",
      drawerId: "p1",
      deck: "Chance",
      rewardLabel: "Got +$50",
      outcomeTone: "gain",
      resolvedAt: 21_100,
    });
  });

  it("records lastRentPaid with payer, owner, tile, and exact rent amount", () => {
    let s = makeMonopolyState(2);
    // p2 owns Boardwalk (tile 39) with 1 house (rent = $200)
    s.properties[39]!.ownerId = "p2";
    s.properties[37]!.ownerId = "p2";
    s.properties[39]!.level = 1;
    s.players.p1!.position = 35;

    const roll2_2 = () => 0.2; // 2+2=4 -> lands on tile 39 (Boardwalk)
    const p1Before = s.players.p1!.cash;
    const p2Before = s.players.p2!.cash;
    s = applyAction(s, { type: "ROLL", playerId: "p1" }, 12_000, roll2_2).state;

    expect(s.players.p1!.cash).toBe(p1Before - 200);
    expect(s.players.p2!.cash).toBe(p2Before + 200);
    expect(s.lastRentPaid).toMatchObject({
      payerId: "p1",
      ownerId: "p2",
      tileIndex: 39,
      tileName: "Delhi",
      amount: 200,
    });
    expect(s.feed[0]!.text).toContain("paid $200 rent to");
  });

  it("grants an extra +$50 bonus when landing directly on Start / GO (+$250 total)", () => {
    let s = makeMonopolyState(2);
    s.players.p1!.position = 36;
    const before = s.players.p1!.cash;
    // Roll 2+2=4 -> lands directly on tile 0 (GO)
    s = applyAction(s, { type: "ROLL", playerId: "p1" }, 10_000, () => 0.2).state;
    expect(s.players.p1!.position).toBe(0);
    expect(s.players.p1!.cash).toBe(before + 250);
    expect(s.feed[0]!.text).toContain("+$50 extra bonus");
  });

  it("enforces 32 houses & 12 hotels bank supply and ₹10 start / +₹1 min auction bid increment", () => {
    let s = makeMonopolyState(2);
    expect(s.housesRemaining).toBe(32);
    expect(s.hotelsRemaining).toBe(12);

    // Exhaust houses down to 0 and verify building is blocked
    s.properties[1]!.ownerId = "p1";
    s.properties[3]!.ownerId = "p1";
    s.housesRemaining = 0;
    expect(canBuildOnTile(s, "p1", 1).ok).toBe(false);

    // Restore 4 houses and test hotel upgrade returns 4 houses & takes 1 hotel
    s.housesRemaining = 1;
    s.properties[1]!.level = 4;
    s.properties[3]!.level = 4;
    s = applyAction(s, { type: "BUILD", playerId: "p1", tileIndex: 1 }, 10_000).state;
    expect(s.properties[1]!.level).toBe(5);
    expect(s.hotelsRemaining).toBe(11);
    expect(s.housesRemaining).toBe(5);

    // Cash auction starts at ₹10 and accepts +₹1 increment (₹11)
    s.players.p1!.position = 5;
    s.phase = "BUY_PROMPT";
    s.pendingBuyTile = 6;
    s = applyAction(s, { type: "SKIP_BUY", playerId: "p1" }, 11_000).state;
    expect(s.phase).toBe("CASH_AUCTION");
    s = applyAction(s, { type: "CASH_BID", playerId: "p1", amount: 10 }, 11_100).state;
    const bid11 = applyAction(s, { type: "CASH_BID", playerId: "p2", amount: 11 }, 11_200);
    expect(bid11.error).toBeUndefined();
    expect(bid11.state.cashAuction?.highestBid).toBe(11);
  });

  it("supports Indian Bankroll (bankroll_in) with 28 Indian tiles, Kismat cards, and ₹ starting cash", () => {
    const s = createInitialBusinessState(
      [
        { playerId: "p1", nickname: "Asha" },
        { playerId: "p2", nickname: "Rohan" },
      ],
      {
        rulesMode: "bankroll_in",
        netWorthGoal: 3000,
        maxRounds: 30,
        botMode: "off",
        turnTimerSec: 30,
      },
      "p1",
      1_000,
      () => 0.4
    );
    expect(s.rulesMode).toBe("bankroll_in");
    expect(s.boardSize).toBe(28);
    expect(getBoardTiles(s)[1]!.name).toBe("Agra");
    expect(getBoardTiles(s)[11]!.name).toBe("Indian Railways");
    expect(getBoardTiles(s)[27]!.name).toBe("New Delhi");
    expect(s.deck).toHaveLength(32);
    expect(s.deck[0]!.startsWith("in-")).toBe(true);
    expect(s.feed[0]!.text).toContain("Indian Bankroll");
  });

  it("forfeits a player after 3 consecutive idle timeouts and returns their tickets to non-owned", () => {
    let s = makeState(3);
    s.properties[1]!.ownerId = "p1";
    s.properties[2]!.ownerId = "p1";
    s.properties[1]!.level = 2;

    // 1st timeout on p1's ROLL -> consecutiveTimeouts becomes 1 and auto-resolves
    s = applyAction(s, { type: "TIMEOUT" }, 100_000, () => 0.2).state;
    if (s.phase === "BUY_PROMPT") {
      // p1 manually skips buy? No, simulate p1 timing out on BUY_PROMPT -> 2nd timeout!
      s = applyAction(s, { type: "TIMEOUT" }, 130_000, () => 0.2).state;
      expect(s.players.p1!.consecutiveTimeouts).toBe(2);
      expect(s.players.p1!.bankrupt).toBe(false);
    } else {
      expect(s.players.p1!.consecutiveTimeouts).toBe(1);
      // Advance p2 & p3 turns
      s = rollDie(s, "p2", 2, 131_000).state;
      if (s.phase === "BUY_PROMPT") s = applyAction(s, { type: "SKIP_BUY", playerId: "p2" }, 131_100).state;
      s = rollDie(s, "p3", 2, 132_000).state;
      if (s.phase === "BUY_PROMPT") s = applyAction(s, { type: "SKIP_BUY", playerId: "p3" }, 132_100).state;
      // 2nd timeout on p1's ROLL
      s = applyAction(s, { type: "TIMEOUT" }, 200_000, () => 0.2).state;
      expect(s.players.p1!.consecutiveTimeouts).toBe(2);
    }

    // Ensure it reaches p1's turn again for the 3rd timeout
    let guard = 0;
    while (getActivePlayerId(s) !== "p1" && guard++ < 10) {
      const aid = getActivePlayerId(s);
      if (s.phase === "ROLL") s = rollDie(s, aid, 2, 210_000 + guard).state;
      else if (s.phase === "BUY_PROMPT") s = applyAction(s, { type: "SKIP_BUY", playerId: aid }, 210_000 + guard).state;
      else if (s.phase === "CARD_POPUP") s = applyAction(s, { type: "ACK_CARD", playerId: aid }, 210_000 + guard).state;
      else s = applyAction(s, { type: "END_TURN", playerId: aid }, 210_000 + guard).state;
    }

    // 3rd timeout on p1 forfeits p1 and returns all owned tickets to bank (ownerId = null)
    s = applyAction(s, { type: "TIMEOUT" }, 300_000, () => 0.2).state;
    expect(s.players.p1!.bankrupt).toBe(true);
    expect(s.properties[1]!.ownerId).toBeNull();
    expect(s.properties[1]!.level).toBe(0);
    expect(s.properties[2]!.ownerId).toBeNull();
  });

  it("allows a player to RESIGN, returning all their owned tickets to non-owned", () => {
    let s = makeState(3);
    s.properties[1]!.ownerId = "p2";
    s.properties[2]!.ownerId = "p2";
    s.properties[1]!.level = 3;

    const res = applyAction(s, { type: "RESIGN", playerId: "p2" }, 50_000);
    expect(res.error).toBeUndefined();
    s = res.state;
    expect(s.players.p2!.bankrupt).toBe(true);
    expect(s.properties[1]!.ownerId).toBeNull();
    expect(s.properties[1]!.level).toBe(0);
    expect(s.properties[2]!.ownerId).toBeNull();
    expect(s.phase).not.toBe("GAME_OVER"); // p1 & p3 remain

    // Now p1 resigns -> p3 wins
    const res2 = applyAction(s, { type: "RESIGN", playerId: "p1" }, 51_000);
    expect(res2.state.phase).toBe("GAME_OVER");
    expect(res2.state.winnerId).toBe("p3");
  });
});
