import type { BlockColor, LuckyCardDef, TileDef } from "./types.js";

export const ECONOMY_CONFIG = {
  boardLength: 28,
  startingCashBase: 1000,
  seatCompensation: [0, 50, 100, 150] as const,
  startSalary: 200,
  publicPrice: 200,
  publicRentPerOwned: 25,
  sellRefundRatio: 0.8,
  buildingSellRefundRatio: 0.8,
  jailTileIndex: 14,
  jailBailCost: 150,
  jailMaxTurns: 3,
  auctionTileIndex: 21,
  chanceTileIndex: 7,
  auctionTradeBonus: 100,
  auctionOfferWindowMs: 15_000,
  minCashBeforeBankruptcy: -500,
  consecutiveTimeoutsToForfeit: 3,
  limitBuildingSupply: false,
  nearestRentMultiplier: 1,
  /** Multipliers for [non-monopoly, full-block-0, 1-house, 2-houses, 3-houses, 4-houses, hotel]. */
  cityRentMultipliers: {
    baseOwned: 1,
    fullBlock: 2,
    levels: [2, 3, 6, 10, 14, 18] as const, // indexed by tile.level 0..5 when owner holds full block
  },
} as const;

export const TOKEN_COLORS = ["#ef4444", "#eab308", "#3b82f6", "#22c55e"] as const;

export const BLOCK_HEX: Record<BlockColor, string> = {
  green: "#8bc34a",
  light_blue: "#63b3ed",
  magenta: "#d9468f",
  orange: "#f59e0b",
  teal: "#10b981",
  brown: "#92572b",
  purple: "#8b5cf6",
  coral_red: "#f45b4f",
  pink: "#d9468f",
  red: "#dc2626",
  yellow: "#eab308",
  dark_blue: "#1d4ed8",
};

export function roundToNearest5(value: number): number {
  return Math.round(value / 5) * 5;
}

function city(index: number, name: string, color: BlockColor, price: number): TileDef {
  return {
    index,
    name,
    kind: "city",
    color,
    price,
    baseRent: roundToNearest5(price * 0.1),
    housePrice: roundToNearest5(price * 0.5),
  };
}

function pub(
  index: number,
  name: string,
  publicKind: "transport" | "utility"
): TileDef {
  return {
    index,
    name,
    kind: "public",
    publicKind,
    price: ECONOMY_CONFIG.publicPrice,
    baseRent: ECONOMY_CONFIG.publicRentPerOwned,
    housePrice: 0,
  };
}

/** 28 tiles clockwise from Start (0, bottom-left corner). */
export const BOARD_TILES: readonly TileDef[] = [
  { index: 0, name: "Start", kind: "start", price: 0, baseRent: 0, housePrice: 0 },
  city(1, "Rio", "green", 100),
  city(2, "Delhi", "green", 100),
  city(3, "Bangkok", "light_blue", 130),
  pub(4, "Harbor", "transport"),
  city(5, "Cairo", "light_blue", 150),
  city(6, "Madrid", "light_blue", 150),
  { index: 7, name: "Lucky Card", kind: "chance", price: 0, baseRent: 0, housePrice: 0 },
  city(8, "Jakarta", "magenta", 170),
  city(9, "Berlin", "magenta", 180),
  city(10, "Moscow", "orange", 200),
  pub(11, "Railway", "transport"),
  city(12, "Toronto", "orange", 200),
  city(13, "Seoul", "orange", 200),
  { index: 14, name: "Jail", kind: "jail", price: 0, baseRent: 0, housePrice: 0 },
  city(15, "Zurich", "teal", 250),
  city(16, "Riyadh", "teal", 250),
  city(17, "Sydney", "brown", 300),
  pub(18, "Electricity", "utility"),
  city(19, "Beijing", "brown", 300),
  city(20, "Dubai", "brown", 300),
  { index: 21, name: "Auction", kind: "auction", price: 0, baseRent: 0, housePrice: 0 },
  city(22, "Paris", "purple", 350),
  city(23, "Hong Kong", "purple", 350),
  city(24, "London", "coral_red", 420),
  pub(25, "Airport", "transport"),
  city(26, "Tokyo", "coral_red", 420),
  city(27, "New York", "coral_red", 450),
] as const;

export const COLOR_BLOCKS: Partial<Record<BlockColor, readonly number[]>> = {
  green: [1, 2],
  light_blue: [3, 5, 6],
  magenta: [8, 9],
  orange: [10, 12, 13],
  teal: [15, 16],
  brown: [17, 19, 20],
  purple: [22, 23],
  coral_red: [24, 26, 27],
};

export const TRANSPORT_INDICES = [4, 11, 25] as const;
export const UTILITY_INDEX = 18;

/** Combined 32-card Lucky deck: 16 US classic Chance + 16 Community Chest. */
export const LUCKY_CARDS: readonly LuckyCardDef[] = [
  // --- 16 Chance cards ---
  {
    id: "ch-1",
    deck: "Chance",
    text: "Advance to Start (collect $200).",
    effect: { kind: "move_to", tileIndex: 0, allowSalary: true, forceSalary: true },
  },
  {
    id: "ch-2",
    deck: "Chance",
    text: "Advance to New York (collect $200 if you pass Start).",
    effect: { kind: "move_to", tileIndex: 27, allowSalary: true },
  },
  {
    id: "ch-3",
    deck: "Chance",
    text: "Advance to Sydney (collect $200 if you pass Start).",
    effect: { kind: "move_to", tileIndex: 17, allowSalary: true },
  },
  {
    id: "ch-4",
    deck: "Chance",
    text: "Advance to Jakarta (collect $200 if you pass Start).",
    effect: { kind: "move_to", tileIndex: 8, allowSalary: true },
  },
  {
    id: "ch-5",
    deck: "Chance",
    text: "Advance to Railway (collect $200 if you pass Start).",
    effect: { kind: "move_to", tileIndex: 11, allowSalary: true },
  },
  {
    id: "ch-6",
    deck: "Chance",
    text: "Advance to the nearest transport property ahead of you: Railway, Harbor or Airport.",
    effect: { kind: "move_nearest", targets: [4, 11, 25], multiplier: ECONOMY_CONFIG.nearestRentMultiplier },
  },
  {
    id: "ch-7",
    deck: "Chance",
    text: "Advance to the nearest transport property ahead of you: Railway, Harbor or Airport.",
    effect: { kind: "move_nearest", targets: [4, 11, 25], multiplier: ECONOMY_CONFIG.nearestRentMultiplier },
  },
  {
    id: "ch-8",
    deck: "Chance",
    text: "Advance to Electricity.",
    effect: { kind: "move_nearest", targets: [18], multiplier: ECONOMY_CONFIG.nearestRentMultiplier },
  },
  {
    id: "ch-9",
    deck: "Chance",
    text: "Go back 3 spaces (no salary).",
    effect: { kind: "move_back", steps: 3 },
  },
  {
    id: "ch-10",
    deck: "Chance",
    text: "Bank pays you a dividend of $50.",
    effect: { kind: "cash", delta: 50 },
  },
  {
    id: "ch-11",
    deck: "Chance",
    text: "Your building loan matures: collect $150.",
    effect: { kind: "cash", delta: 150 },
  },
  {
    id: "ch-12",
    deck: "Chance",
    text: "Speeding fine: pay $15.",
    effect: { kind: "cash", delta: -15 },
  },
  {
    id: "ch-13",
    deck: "Chance",
    text: "You are elected Chairman of the Board: pay $50 to each other player.",
    effect: { kind: "pay_each_player", amount: 50 },
  },
  {
    id: "ch-14",
    deck: "Chance",
    text: "General repairs: pay $25 per house and $100 per hotel you own.",
    effect: { kind: "repairs", perHouse: 25, perHotel: 100 },
  },
  {
    id: "ch-15",
    deck: "Chance",
    text: "Go to Jail (no salary).",
    effect: { kind: "go_to_jail" },
  },
  {
    id: "ch-16",
    deck: "Chance",
    text: "Get Out of Jail Free.",
    effect: { kind: "get_out_of_jail" },
  },

  // --- 16 Community Chest cards ---
  {
    id: "cc-1",
    deck: "Community Chest",
    text: "Advance to Start (collect $200).",
    effect: { kind: "move_to", tileIndex: 0, allowSalary: true, forceSalary: true },
  },
  {
    id: "cc-2",
    deck: "Community Chest",
    text: "Bank error in your favor: collect $200.",
    effect: { kind: "cash", delta: 200 },
  },
  {
    id: "cc-3",
    deck: "Community Chest",
    text: "Sale of stock: collect $50.",
    effect: { kind: "cash", delta: 50 },
  },
  {
    id: "cc-4",
    deck: "Community Chest",
    text: "Holiday fund matures: collect $100.",
    effect: { kind: "cash", delta: 100 },
  },
  {
    id: "cc-5",
    deck: "Community Chest",
    text: "Income tax refund: collect $20.",
    effect: { kind: "cash", delta: 20 },
  },
  {
    id: "cc-6",
    deck: "Community Chest",
    text: "It is your birthday: collect $10 from each other player.",
    effect: { kind: "collect_each_player", amount: 10 },
  },
  {
    id: "cc-7",
    deck: "Community Chest",
    text: "Life insurance matures: collect $100.",
    effect: { kind: "cash", delta: 100 },
  },
  {
    id: "cc-8",
    deck: "Community Chest",
    text: "Consultancy fee: collect $25.",
    effect: { kind: "cash", delta: 25 },
  },
  {
    id: "cc-9",
    deck: "Community Chest",
    text: "Second prize in a beauty contest: collect $10.",
    effect: { kind: "cash", delta: 10 },
  },
  {
    id: "cc-10",
    deck: "Community Chest",
    text: "You inherit $100.",
    effect: { kind: "cash", delta: 100 },
  },
  {
    id: "cc-11",
    deck: "Community Chest",
    text: "Doctor's fee: pay $50.",
    effect: { kind: "cash", delta: -50 },
  },
  {
    id: "cc-12",
    deck: "Community Chest",
    text: "Hospital fees: pay $100.",
    effect: { kind: "cash", delta: -100 },
  },
  {
    id: "cc-13",
    deck: "Community Chest",
    text: "School fees: pay $50.",
    effect: { kind: "cash", delta: -50 },
  },
  {
    id: "cc-14",
    deck: "Community Chest",
    text: "Street repairs: pay $40 per house and $115 per hotel you own.",
    effect: { kind: "repairs", perHouse: 40, perHotel: 115 },
  },
  {
    id: "cc-15",
    deck: "Community Chest",
    text: "Go to Jail (no salary).",
    effect: { kind: "go_to_jail" },
  },
  {
    id: "cc-16",
    deck: "Community Chest",
    text: "Get Out of Jail Free.",
    effect: { kind: "get_out_of_jail" },
  },
] as const;

export const CARD_BY_ID: Record<string, LuckyCardDef> = Object.fromEntries(
  LUCKY_CARDS.map((c) => [c.id, c])
);

/** 28 Indian Bankroll tiles clockwise from Start (0, bottom-left corner), priced in INR (₹). */
export const INDIAN_BANKROLL_TILES: readonly TileDef[] = [
  { index: 0, name: "Start", kind: "start", price: 0, baseRent: 0, housePrice: 0 },
  city(1, "Agra", "green", 100),
  city(2, "Varanasi", "green", 100),
  city(3, "Bhopal", "light_blue", 130),
  pub(4, "Mumbai Port", "transport"),
  city(5, "Jaipur", "light_blue", 150),
  city(6, "Lucknow", "light_blue", 150),
  { index: 7, name: "Kismat", kind: "chance", price: 0, baseRent: 0, housePrice: 0 },
  city(8, "Surat", "magenta", 170),
  city(9, "Indore", "magenta", 180),
  city(10, "Pune", "orange", 200),
  pub(11, "Indian Railways", "transport"),
  city(12, "Ahmedabad", "orange", 200),
  city(13, "Chandigarh", "orange", 200),
  { index: 14, name: "Jail", kind: "jail", price: 0, baseRent: 0, housePrice: 0 },
  city(15, "Kochi", "teal", 250),
  city(16, "Goa", "teal", 250),
  city(17, "Kolkata", "brown", 300),
  pub(18, "Bijli Board", "utility"),
  city(19, "Chennai", "brown", 300),
  city(20, "Hyderabad", "brown", 300),
  { index: 21, name: "Auction", kind: "auction", price: 0, baseRent: 0, housePrice: 0 },
  city(22, "Noida", "purple", 350),
  city(23, "Gurugram", "purple", 350),
  pub(24, "IGI Airport", "transport"),
  city(25, "Bengaluru", "coral_red", 420),
  city(26, "Mumbai", "coral_red", 420),
  city(27, "New Delhi", "coral_red", 450),
] as const;

export const INDIAN_LUCKY_CARDS: readonly LuckyCardDef[] = [
  {
    id: "in-ch-1",
    deck: "Chance",
    text: "Advance to Start (collect ₹200).",
    effect: { kind: "move_to", tileIndex: 0, allowSalary: true, forceSalary: true },
  },
  {
    id: "in-ch-2",
    deck: "Chance",
    text: "Advance to New Delhi (collect ₹200 if you pass Start).",
    effect: { kind: "move_to", tileIndex: 27, allowSalary: true },
  },
  {
    id: "in-ch-3",
    deck: "Chance",
    text: "Advance to Kolkata (collect ₹200 if you pass Start).",
    effect: { kind: "move_to", tileIndex: 17, allowSalary: true },
  },
  {
    id: "in-ch-4",
    deck: "Chance",
    text: "Advance to Surat (collect ₹200 if you pass Start).",
    effect: { kind: "move_to", tileIndex: 8, allowSalary: true },
  },
  {
    id: "in-ch-5",
    deck: "Chance",
    text: "Advance to Indian Railways (collect ₹200 if you pass Start).",
    effect: { kind: "move_to", tileIndex: 11, allowSalary: true },
  },
  {
    id: "in-ch-6",
    deck: "Chance",
    text: "Advance to the nearest transport ahead: Indian Railways, Mumbai Port or IGI Airport.",
    effect: { kind: "move_nearest", targets: [4, 11, 24], multiplier: ECONOMY_CONFIG.nearestRentMultiplier },
  },
  {
    id: "in-ch-7",
    deck: "Chance",
    text: "Advance to the nearest transport ahead: Indian Railways, Mumbai Port or IGI Airport.",
    effect: { kind: "move_nearest", targets: [4, 11, 24], multiplier: ECONOMY_CONFIG.nearestRentMultiplier },
  },
  {
    id: "in-ch-8",
    deck: "Chance",
    text: "Advance to Bijli Board.",
    effect: { kind: "move_nearest", targets: [18], multiplier: ECONOMY_CONFIG.nearestRentMultiplier },
  },
  {
    id: "in-ch-9",
    deck: "Chance",
    text: "Go back 3 spaces (no salary).",
    effect: { kind: "move_back", steps: 3 },
  },
  {
    id: "in-ch-10",
    deck: "Chance",
    text: "Bank pays you a dividend of ₹50.",
    effect: { kind: "cash", delta: 50 },
  },
  {
    id: "in-ch-11",
    deck: "Chance",
    text: "Your building loan matures: collect ₹150.",
    effect: { kind: "cash", delta: 150 },
  },
  {
    id: "in-ch-12",
    deck: "Chance",
    text: "Traffic challan: pay ₹15.",
    effect: { kind: "cash", delta: -15 },
  },
  {
    id: "in-ch-13",
    deck: "Chance",
    text: "You are elected Chairman of the Board: pay ₹50 to each other player.",
    effect: { kind: "pay_each_player", amount: 50 },
  },
  {
    id: "in-ch-14",
    deck: "Chance",
    text: "General repairs: pay ₹25 per house and ₹100 per hotel you own.",
    effect: { kind: "repairs", perHouse: 25, perHotel: 100 },
  },
  {
    id: "in-ch-15",
    deck: "Chance",
    text: "Go to Jail (no salary).",
    effect: { kind: "go_to_jail" },
  },
  {
    id: "in-ch-16",
    deck: "Chance",
    text: "Get Out of Jail Free.",
    effect: { kind: "get_out_of_jail" },
  },
  {
    id: "in-cc-1",
    deck: "Community Chest",
    text: "Advance to Start (collect ₹200).",
    effect: { kind: "move_to", tileIndex: 0, allowSalary: true, forceSalary: true },
  },
  {
    id: "in-cc-2",
    deck: "Community Chest",
    text: "Bank error in your favor: collect ₹200.",
    effect: { kind: "cash", delta: 200 },
  },
  {
    id: "in-cc-3",
    deck: "Community Chest",
    text: "Sale of shares: collect ₹50.",
    effect: { kind: "cash", delta: 50 },
  },
  {
    id: "in-cc-4",
    deck: "Community Chest",
    text: "Festive bonus matures: collect ₹100.",
    effect: { kind: "cash", delta: 100 },
  },
  {
    id: "in-cc-5",
    deck: "Community Chest",
    text: "Income tax refund: collect ₹20.",
    effect: { kind: "cash", delta: 20 },
  },
  {
    id: "in-cc-6",
    deck: "Community Chest",
    text: "It is your birthday: collect ₹10 from each other player.",
    effect: { kind: "collect_each_player", amount: 10 },
  },
  {
    id: "in-cc-7",
    deck: "Community Chest",
    text: "LIC policy matures: collect ₹100.",
    effect: { kind: "cash", delta: 100 },
  },
  {
    id: "in-cc-8",
    deck: "Community Chest",
    text: "Consultancy fee: collect ₹25.",
    effect: { kind: "cash", delta: 25 },
  },
  {
    id: "in-cc-9",
    deck: "Community Chest",
    text: "Second prize in a talent contest: collect ₹10.",
    effect: { kind: "cash", delta: 10 },
  },
  {
    id: "in-cc-10",
    deck: "Community Chest",
    text: "You inherit ₹100.",
    effect: { kind: "cash", delta: 100 },
  },
  {
    id: "in-cc-11",
    deck: "Community Chest",
    text: "Doctor's fee: pay ₹50.",
    effect: { kind: "cash", delta: -50 },
  },
  {
    id: "in-cc-12",
    deck: "Community Chest",
    text: "Hospital fees: pay ₹100.",
    effect: { kind: "cash", delta: -100 },
  },
  {
    id: "in-cc-13",
    deck: "Community Chest",
    text: "School fees: pay ₹50.",
    effect: { kind: "cash", delta: -50 },
  },
  {
    id: "in-cc-14",
    deck: "Community Chest",
    text: "Street repairs: pay ₹40 per house and ₹115 per hotel you own.",
    effect: { kind: "repairs", perHouse: 40, perHotel: 115 },
  },
  {
    id: "in-cc-15",
    deck: "Community Chest",
    text: "Go to Jail (no salary).",
    effect: { kind: "go_to_jail" },
  },
  {
    id: "in-cc-16",
    deck: "Community Chest",
    text: "Get Out of Jail Free.",
    effect: { kind: "get_out_of_jail" },
  },
] as const;

export const INDIAN_CARD_BY_ID: Record<string, LuckyCardDef> = Object.fromEntries(
  INDIAN_LUCKY_CARDS.map((c) => [c.id, c])
);
