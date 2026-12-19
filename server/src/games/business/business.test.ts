import { describe, expect, it } from "vitest";
import {
  BOARD_TILES,
  COLOR_BLOCKS,
  ECONOMY_CONFIG,
  LUCKY_CARDS,
} from "./config.js";
import {
  applyAction,
  calculateNetWorth,
  canBuildOnTile,
  canSellBuildingOnTile,
  canSellPropertyTile,
  computeTileRent,
  createInitialBusinessState,
  getActivePlayerId,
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
          const levels = COLOR_BLOCKS[color].map((idx) => state.properties[idx]!.level);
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
  });
});
