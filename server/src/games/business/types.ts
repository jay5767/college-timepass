export type RulesMode = "bankroll" | "bankroll_in" | "monopoly";

export type BlockColor =
  | "green"
  | "light_blue"
  | "magenta"
  | "orange"
  | "teal"
  | "brown"
  | "purple"
  | "coral_red"
  | "pink"
  | "red"
  | "yellow"
  | "dark_blue";

export type TileKind =
  | "start"
  | "city"
  | "public"
  | "chance"
  | "jail"
  | "auction"
  | "tax"
  | "free_parking"
  | "go_to_jail";

export type PublicSubKind = "transport" | "utility";

export interface TileDef {
  index: number;
  name: string;
  kind: TileKind;
  publicKind?: PublicSubKind;
  color?: BlockColor;
  price: number;
  baseRent: number;
  housePrice: number;
  /** Optional Monopoly full rent array: [base, 1H, 2H, 3H, 4H, Hotel] */
  rents?: [number, number, number, number, number, number];
  taxAmount?: number;
  deckKind?: CardDeckKind;
  subtitle?: string;
}

export type CardDeckKind = "Chance" | "Community Chest";

export type CardEffect =
  | { kind: "move_to"; tileIndex: number; allowSalary: boolean; forceSalary?: boolean }
  | { kind: "move_nearest"; targets: number[]; multiplier: number; utilityDiceMultiplier?: number }
  | { kind: "move_back"; steps: number }
  | { kind: "cash"; delta: number }
  | { kind: "pay_each_player"; amount: number }
  | { kind: "collect_each_player"; amount: number }
  | { kind: "repairs"; perHouse: number; perHotel: number }
  | { kind: "go_to_jail" }
  | { kind: "get_out_of_jail" };

export interface LuckyCardDef {
  id: string;
  deck: CardDeckKind;
  text: string;
  effect: CardEffect;
}

export type BusinessPhase =
  | "JAIL_DECISION"
  | "ROLL"
  | "BUY_PROMPT"
  | "CASH_AUCTION"
  | "CARD_POPUP"
  | "AUCTION_SELECT"
  | "AUCTION_BID"
  | "AUCTION_REVIEW"
  | "POST_ACTION"
  | "NEGATIVE_CASH"
  | "GAME_OVER";

export interface BusinessSettings {
  rulesMode?: RulesMode;
  netWorthGoal: 0 | 3000 | 5000 | 7000;
  maxRounds: 30 | 50 | 0; // 0 = unlimited
  botMode: "auto" | "1_bot" | "off";
  turnTimerSec: number;
}

export interface PropertyState {
  tileIndex: number;
  ownerId: string | null;
  /** 0 = no buildings, 1..4 = houses, 5 = hotel */
  level: number;
  mortgaged?: boolean;
}

export interface BusinessPlayerState {
  playerId: string;
  nickname: string;
  isBot: boolean;
  avatarId?: string;
  tokenColor: string;
  position: number;
  cash: number;
  jailTurnsLeft: number;
  jailCardIds: string[];
  bankrupt: boolean;
  forfeited: boolean;
  consecutiveTimeouts: number;
  connected: boolean;
}

export interface AuctionBidProposal {
  bidderId: string;
  tileIndex: number;
  submittedAt?: number;
}

export interface AuctionState {
  initiatorId: string;
  tradeBoxOpen?: boolean;
  offeredTileIndex: number | null;
  proposals: AuctionBidProposal[];
  passedBidderIds?: string[];
  offerDeadlineAt: number | null;
  selectedBidderId?: string | null;
  origin?: "tile" | "turn";
  returnBonusRoll?: boolean;
}

export interface CashAuctionState {
  tileIndex: number;
  highestBid: number;
  highestBidderId: string | null;
  passedIds: string[];
  eligibleIds: string[];
  deadlineAt: number;
}

export interface PendingCardState {
  cardId: string;
  drawerId: string;
  deck: CardDeckKind;
  text: string;
  rewardLabel?: string;
  outcomeTone?: "gain" | "loss" | "move" | "jail" | "neutral";
}

export interface LastResolvedCardSnapshot {
  cardId: string;
  drawerId: string;
  drawerName: string;
  deck: CardDeckKind;
  text: string;
  rewardLabel: string;
  outcomeTone: "gain" | "loss" | "move" | "jail" | "neutral";
  resolvedAt: number;
}

export interface LastRentPaidSnapshot {
  id: string;
  payerId: string;
  payerName: string;
  payerColor: string;
  ownerId: string;
  ownerName: string;
  ownerColor: string;
  tileIndex: number;
  tileName: string;
  amount: number;
  at: number;
}

export interface BusinessFeedEntry {
  id: string;
  text: string;
  at: number;
}

export interface DiceRollSnapshot {
  value: number;
  dice?: [number, number];
  isDoubles?: boolean;
  rolledById: string;
  fromPos: number;
  toPos: number;
  at: number;
}

export interface BusinessState {
  rulesMode: RulesMode;
  boardSize: 28 | 40;
  settings: BusinessSettings;
  hostId: string;
  phase: BusinessPhase;
  playerOrder: string[];
  activeTurnIndex: number;
  roundNumber: number;
  startedAt: number;
  phaseDeadlineAt: number;
  bonusRollPending: boolean;
  consecutiveDoubles: number;
  players: Record<string, BusinessPlayerState>;
  properties: Record<number, PropertyState>;
  deck: string[];
  discardPile: string[];
  chanceDeck?: string[];
  chanceDiscard?: string[];
  chestDeck?: string[];
  chestDiscard?: string[];
  heldJailCards: Record<string, string>; // cardId -> ownerId
  housesRemaining?: number;
  hotelsRemaining?: number;
  pendingBuyTile: number | null;
  pendingCard: PendingCardState | null;
  lastResolvedCard: LastResolvedCardSnapshot | null;
  lastRentPaid: LastRentPaidSnapshot | null;
  auction: AuctionState | null;
  cashAuction: CashAuctionState | null;
  lastRoll: DiceRollSnapshot | null;
  winnerId: string | null;
  endReason: string | null;
  feed: BusinessFeedEntry[];
  bankNetIssued: number;
  nextEventSeq: number;
}

export type BusinessAction =
  | { type: "ROLL"; playerId: string }
  | { type: "BUY"; playerId: string }
  | { type: "SKIP_BUY"; playerId: string }
  | { type: "BUILD"; playerId: string; tileIndex: number }
  | { type: "SELL_BUILDING"; playerId: string; tileIndex: number }
  | { type: "SELL_PROPERTY"; playerId: string; tileIndex: number }
  | { type: "MORTGAGE"; playerId: string; tileIndex: number }
  | { type: "UNMORTGAGE"; playerId: string; tileIndex: number }
  | { type: "CASH_BID"; playerId: string; amount: number }
  | { type: "CASH_PASS"; playerId: string }
  | { type: "PAY_JAIL"; playerId: string }
  | { type: "USE_JAIL_CARD"; playerId: string }
  | { type: "WAIT_JAIL"; playerId: string }
  | { type: "OPEN_TRADE_BOX"; playerId: string }
  | { type: "AUCTION_OFFER"; playerId: string; tileIndex: number }
  | { type: "AUCTION_REMOVE_OFFER"; playerId: string }
  | { type: "AUCTION_BID"; playerId: string; tileIndex: number }
  | { type: "AUCTION_WITHDRAW_BID"; playerId: string }
  | { type: "AUCTION_PASS_BID"; playerId: string }
  | { type: "AUCTION_SELECT_TARGET"; playerId: string; bidderId: string | null }
  | { type: "AUCTION_ACCEPT"; playerId: string; bidderId: string }
  | { type: "AUCTION_CANCEL"; playerId: string }
  | { type: "ACK_CARD"; playerId: string }
  | { type: "END_TURN"; playerId: string }
  | { type: "RESIGN"; playerId: string }
  | { type: "TIMEOUT"; playerId?: string };

export interface BusinessEngineEvent {
  kind: string;
  message: string;
  tileIndex?: number;
  playerId?: string;
}
