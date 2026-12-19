export type BlockColor =
  | "green"
  | "light_blue"
  | "magenta"
  | "orange"
  | "teal"
  | "brown"
  | "purple"
  | "coral_red";

export type TileKind = "start" | "city" | "public" | "chance" | "jail" | "auction";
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
}

export type CardDeckKind = "Chance" | "Community Chest";

export type CardEffect =
  | { kind: "move_to"; tileIndex: number; allowSalary: boolean; forceSalary?: boolean }
  | { kind: "move_nearest"; targets: number[]; multiplier: number }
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
  | "CARD_POPUP"
  | "AUCTION_SELECT"
  | "AUCTION_BID"
  | "POST_ACTION"
  | "NEGATIVE_CASH"
  | "GAME_OVER";

export interface BusinessSettings {
  netWorthGoal: 3000 | 5000 | 7000;
  maxRounds: 30 | 50 | 0; // 0 = unlimited
  botMode: "auto" | "1_bot" | "off";
  turnTimerSec: number;
}

export interface PropertyState {
  tileIndex: number;
  ownerId: string | null;
  /** 0 = no buildings, 1..4 = houses, 5 = hotel */
  level: number;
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
}

export interface AuctionState {
  initiatorId: string;
  offeredTileIndex: number | null;
  proposals: AuctionBidProposal[];
  offerDeadlineAt: number | null;
}

export interface PendingCardState {
  cardId: string;
  drawerId: string;
  deck: CardDeckKind;
  text: string;
}

export interface BusinessFeedEntry {
  id: string;
  text: string;
  at: number;
}

export interface DiceRollSnapshot {
  value: number;
  rolledById: string;
  fromPos: number;
  toPos: number;
  at: number;
}

export interface BusinessState {
  settings: BusinessSettings;
  hostId: string;
  phase: BusinessPhase;
  playerOrder: string[];
  activeTurnIndex: number;
  roundNumber: number;
  startedAt: number;
  phaseDeadlineAt: number;
  bonusRollPending: boolean;
  players: Record<string, BusinessPlayerState>;
  properties: Record<number, PropertyState>;
  deck: string[];
  discardPile: string[];
  heldJailCards: Record<string, string>; // cardId -> ownerId
  pendingBuyTile: number | null;
  pendingCard: PendingCardState | null;
  auction: AuctionState | null;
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
  | { type: "PAY_JAIL"; playerId: string }
  | { type: "USE_JAIL_CARD"; playerId: string }
  | { type: "WAIT_JAIL"; playerId: string }
  | { type: "AUCTION_OFFER"; playerId: string; tileIndex: number }
  | { type: "AUCTION_BID"; playerId: string; tileIndex: number }
  | { type: "AUCTION_ACCEPT"; playerId: string; bidderId: string }
  | { type: "AUCTION_CANCEL"; playerId: string }
  | { type: "ACK_CARD"; playerId: string }
  | { type: "END_TURN"; playerId: string }
  | { type: "TIMEOUT"; playerId?: string };

export interface BusinessEngineEvent {
  kind: string;
  message: string;
  tileIndex?: number;
  playerId?: string;
}
