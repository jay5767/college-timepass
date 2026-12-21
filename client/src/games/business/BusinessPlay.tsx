import { memo, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Anchor,
  ArrowLeft,
  Building2,
  Car,
  Clock,
  Coins,
  Droplets,
  Flag,
  Gavel,
  Gift,
  HelpCircle,
  KeyRound,
  LogOut,
  MoreVertical,
  Plane,
  ScrollText,
  Sparkles,
  TrainFront,
  Volume2,
  VolumeX,
  X,
  Zap,
} from "lucide-react";
import { PLANNED_GAME_CATALOG } from "@ctp/shared";
import type { GamePlayProps } from "../../registry/GameRegistry";
import { useSocket } from "../../context/SocketContext";
import { useSound } from "../../context/SoundContext";
import { PlayerAvatar } from "../../components/PlayerAvatar";
import { HowToPlayModal } from "../../components/HowToPlayModal";
import { AnimatedDice } from "./AnimatedDice";
import { CenterCampusPhoto } from "./CenterArt";
import {
  BLOCK_HEX_UI,
  TileCardPanel,
  type BusinessTilePublic,
} from "./TileCardPanel";
import {
  TicketTradingBox,
  type AuctionStatePublic,
} from "./TicketTradingBox";

interface BusinessPlayerPublic {
  playerId: string;
  nickname: string;
  isBot: boolean;
  avatarId?: string;
  tokenColor: string;
  position: number;
  cash: number;
  netWorth: number;
  jailTurnsLeft: number;
  jailCardsCount: number;
  bankrupt: boolean;
  connected: boolean;
  isTurn: boolean;
}

interface BusinessView {
  rulesMode?: "monopoly" | "bankroll" | "bankroll_in";
  boardSize?: 28 | 40;
  jailBailCost?: number;
  housesRemaining?: number;
  hotelsRemaining?: number;
  phase:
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
  hostId: string;
  netWorthGoal: number;
  maxRounds: number;
  roundNumber: number;
  roundsLeft: number | null;
  activePlayerId: string;
  bonusRollPending: boolean;
  phaseDeadlineAt: number;
  turnTimerSec: number;
  lastRoll: {
    value: number;
    dice?: [number, number];
    isDoubles?: boolean;
    rolledById: string;
    fromPos: number;
    toPos: number;
    at: number;
  } | null;
  pendingBuyTile: number | null;
  pendingCard: {
    cardId: string;
    drawerId: string;
    deck: "Chance" | "Community Chest";
    text: string;
    rewardLabel?: string;
    outcomeTone?: "gain" | "loss" | "move" | "jail" | "neutral";
  } | null;
  lastResolvedCard?: {
    cardId: string;
    drawerId: string;
    drawerName: string;
    deck: "Chance" | "Community Chest";
    text: string;
    rewardLabel: string;
    outcomeTone: "gain" | "loss" | "move" | "jail" | "neutral";
    resolvedAt: number;
  } | null;
  lastRentPaid?: {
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
  } | null;
  auction: AuctionStatePublic | null;
  cashAuction?: {
    tileIndex: number;
    highestBid: number;
    highestBidderId: string | null;
    passedIds: string[];
    eligibleIds: string[];
    deadlineAt: number;
  } | null;
  selfTradableTiles: number[];
  canOpenTradeBox?: boolean;
  tiles: BusinessTilePublic[];
  players: BusinessPlayerPublic[];
  feed: Array<{ id: string; text: string; at: number }>;
  winnerId: string | null;
  endReason: string | null;
}

interface CashDeltaBadge {
  id: number;
  amount: number;
}

/** Maps tile index around 11x11 Monopoly (bottom-right GO=0 clockwise) OR 8x8 Bankroll (bottom-left Start=0 clockwise). */
function gridPositionForTile(
  idx: number,
  boardSize: number
): { gridColumn: number; gridRow: number } {
  if (boardSize === 40) {
    if (idx === 0) return { gridColumn: 11, gridRow: 11 };
    if (idx >= 1 && idx <= 9) return { gridColumn: 11 - idx, gridRow: 11 };
    if (idx === 10) return { gridColumn: 1, gridRow: 11 };
    if (idx >= 11 && idx <= 19) return { gridColumn: 1, gridRow: 21 - idx };
    if (idx === 20) return { gridColumn: 1, gridRow: 1 };
    if (idx >= 21 && idx <= 29) return { gridColumn: idx - 19, gridRow: 1 };
    if (idx === 30) return { gridColumn: 11, gridRow: 1 };
    return { gridColumn: 11, gridRow: idx - 29 };
  }

  if (idx === 0) return { gridColumn: 1, gridRow: 8 };
  if (idx >= 1 && idx <= 6) return { gridColumn: 1, gridRow: 8 - idx };
  if (idx === 7) return { gridColumn: 1, gridRow: 1 };
  if (idx >= 8 && idx <= 13) return { gridColumn: idx - 6, gridRow: 1 };
  if (idx === 14) return { gridColumn: 8, gridRow: 1 };
  if (idx >= 15 && idx <= 20) return { gridColumn: 8, gridRow: idx - 13 };
  if (idx === 21) return { gridColumn: 8, gridRow: 8 };
  return { gridColumn: 29 - idx, gridRow: 8 };
}

/** Multi-token slot offsets inside a single tile so 2-4 tokens never overlap cleanly. */
const TOKEN_OFFSETS: Array<[number, number]> = [
  [-1.5, -1.5],
  [1.5, -1.5],
  [-1.5, 1.5],
  [1.5, 1.5],
];

function PublicTileIcon({
  tile,
  isMonopoly,
}: {
  tile: BusinessTilePublic;
  isMonopoly: boolean;
}) {
  const cls = isMonopoly ? "w-3 h-3 sm:w-4 sm:h-4" : "w-3.5 h-3.5 sm:w-5 sm:h-5";
  if (isMonopoly) {
    if (tile.publicKind === "utility") {
      return tile.index === 12 ? (
        <Zap className={`${cls} text-amber-500`} />
      ) : (
        <Droplets className={`${cls} text-sky-600`} />
      );
    }
    return <TrainFront className={`${cls} text-slate-800`} />;
  }
  if (tile.index === 4) return <Anchor className={`${cls} text-sky-600`} />;
  if (tile.index === 11) return <TrainFront className={`${cls} text-rose-600`} />;
  if (tile.index === 18) return <Zap className={`${cls} text-amber-500`} />;
  return <Plane className={`${cls} text-orange-500`} />;
}

function TurnTimerStrip({
  phaseDeadlineAt,
  phase,
  turnTimerSec,
  getServerNow,
}: {
  phaseDeadlineAt: number;
  phase: BusinessView["phase"];
  turnTimerSec: number;
  getServerNow: () => number;
}) {
  const [secondsLeft, setSecondsLeft] = useState(30);
  const [timeProgress, setTimeProgress] = useState(1);

  useEffect(() => {
    const totalMs =
      phase === "AUCTION_BID"
        ? 15_000
        : phase === "CASH_AUCTION"
        ? 12_000
        : Math.max(5_000, (turnTimerSec || 30) * 1000);
    const update = () => {
      const remMs = Math.max(0, phaseDeadlineAt - getServerNow());
      setSecondsLeft(Math.ceil(remMs / 1000));
      setTimeProgress(Math.max(0, Math.min(1, remMs / totalMs)));
    };
    update();
    const id = window.setInterval(update, 200);
    return () => window.clearInterval(id);
  }, [phaseDeadlineAt, phase, turnTimerSec, getServerNow]);

  return (
    <>
      <Clock className="w-3.5 h-3.5 text-slate-200" />
      <div className="w-16 h-2 rounded-full bg-black/45 overflow-hidden border border-white/15">
        <div
          style={{ width: `${Math.round(timeProgress * 100)}%` }}
          className="h-full bg-amber-400 transition-[width] duration-200"
        />
      </div>
      <span className="text-[10px] font-mono-tabular text-amber-300">
        {secondsLeft}s
      </span>
    </>
  );
}

function PhaseSecondsSpan({
  phaseDeadlineAt,
  getServerNow,
}: {
  phaseDeadlineAt: number;
  getServerNow: () => number;
}) {
  const [sec, setSec] = useState(() =>
    Math.max(0, Math.ceil((phaseDeadlineAt - getServerNow()) / 1000))
  );

  useEffect(() => {
    const update = () => {
      setSec(Math.max(0, Math.ceil((phaseDeadlineAt - getServerNow()) / 1000)));
    };
    update();
    const id = window.setInterval(update, 250);
    return () => window.clearInterval(id);
  }, [phaseDeadlineAt, getServerNow]);

  return <span className="font-mono-tabular shrink-0 ml-2">{sec}s</span>;
}

function PortfolioMiniTicket({
  tile,
  cur = "$",
  onClick,
}: {
  tile: BusinessTilePublic;
  cur?: string;
  onClick: () => void;
}) {
  const bgHex = tile.color
    ? BLOCK_HEX_UI[tile.color] ?? "#475569"
    : tile.publicKind === "utility"
    ? "#d97706"
    : tile.index === 4
    ? "#0284c7"
    : tile.index === 24
    ? "#ea580c"
    : "#0f766e";

  return (
    <button
      type="button"
      onClick={onClick}
      style={{ backgroundColor: bgHex }}
      className="relative rounded-lg p-1.5 min-h-[58px] text-white border border-white/75 shadow-sm hover:brightness-110 active:scale-95 transition flex flex-col items-center justify-between text-center overflow-hidden"
    >
      <span className="px-1.5 py-[1px] rounded bg-black/30 border border-white/45 text-[9px] font-extrabold font-mono-tabular leading-tight">
        {tile.mortgaged ? "MORT" : `${cur}${tile.currentRent}`}
      </span>
      <span className="text-[9px] font-extrabold uppercase tracking-tight leading-tight line-clamp-2 drop-shadow-[0_1px_1px_rgba(0,0,0,0.35)]">
        {tile.name}
      </span>
      {tile.level > 0 && (
        <span className="text-[8px] font-black px-1 rounded bg-white/90 text-emerald-700 leading-tight">
          {tile.level === 5 ? "HOTEL" : `${tile.level}H`}
        </span>
      )}
    </button>
  );
}

/** Isolated GPU-friendly floating token layer so 12-tile hops never re-render the 40-tile board. */
const BusinessTokensLayer = memo(function BusinessTokensLayer({
  players,
  lastRoll,
  boardSize,
  gridDim,
  onPieceSound,
  onDiceSettled,
  onMoveFinished,
}: {
  players: BusinessPlayerPublic[];
  lastRoll: BusinessView["lastRoll"];
  boardSize: number;
  gridDim: number;
  onPieceSound: () => void;
  onDiceSettled: () => void;
  onMoveFinished: () => void;
}) {
  const [animatedPos, setAnimatedPos] = useState<Record<string, number>>(() => {
    const init: Record<string, number> = {};
    for (const p of players) init[p.playerId] = p.position;
    return init;
  });
  const [hoppingPlayerId, setHoppingPlayerId] = useState<string | null>(null);
  const prevRollAtRef = useRef<number>(lastRoll?.at ?? 0);
  const isAnimatingRef = useRef<boolean>(false);
  const hoppingIdRef = useRef<string | null>(null);
  const pieceSoundRef = useRef(onPieceSound);
  pieceSoundRef.current = onPieceSound;
  const diceSettledRef = useRef(onDiceSettled);
  diceSettledRef.current = onDiceSettled;
  const moveFinishedRef = useRef(onMoveFinished);
  moveFinishedRef.current = onMoveFinished;

  // Sync initial positions & non-roll teleports (Chance cards / Jail) when not actively hopping
  useEffect(() => {
    if (isAnimatingRef.current) return;
    setAnimatedPos((prev) => {
      const next: Record<string, number> = { ...prev };
      let changed = false;
      for (const p of players) {
        if (next[p.playerId] === undefined) {
          next[p.playerId] = p.position;
          changed = true;
        } else if (
          p.playerId !== hoppingIdRef.current &&
          (!lastRoll || lastRoll.at === prevRollAtRef.current) &&
          next[p.playerId] !== p.position
        ) {
          next[p.playerId] = p.position;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [players, lastRoll]);

  // Sequenced Roll Settle (460ms) -> Immediate Brisk Tile-by-Tile Hop (95-115ms/step) -> Finish (60ms)
  useEffect(() => {
    if (!lastRoll || lastRoll.at === prevRollAtRef.current) return;
    prevRollAtRef.current = lastRoll.at;

    const { rolledById, fromPos, toPos, value } = lastRoll;
    isAnimatingRef.current = true;
    hoppingIdRef.current = rolledById;
    setHoppingPlayerId(rolledById);

    const steps: number[] = [];
    for (let s = 1; s <= value; s++) {
      steps.push((fromPos + s) % boardSize);
    }
    if (steps.length === 0 || steps[steps.length - 1] !== toPos) {
      steps.push(toPos);
    }
    const stepMs = steps.length > 6 ? 260 : 300;

    let stepTimer: number | undefined;
    let startHopTimer: number | undefined;
    let finishTimer: number | undefined;

    const settleRollTimer = window.setTimeout(() => {
      diceSettledRef.current();
    }, 460);

    // Brief beat on the landed dice faces (~820ms) before stepping tile-by-tile so every roll is easy to read
    startHopTimer = window.setTimeout(() => {
      let stepIdx = 0;
      const runHop = () => {
        const pos = steps[stepIdx];
        if (pos !== undefined) {
          setAnimatedPos((prev) => ({ ...prev, [rolledById]: pos }));
          pieceSoundRef.current();
        }
        stepIdx += 1;
        if (stepIdx < steps.length) {
          stepTimer = window.setTimeout(runHop, stepMs);
        } else {
          finishTimer = window.setTimeout(() => {
            setAnimatedPos((prev) => {
              const next = { ...prev };
              delete next[rolledById];
              return next;
            });
            hoppingIdRef.current = null;
            isAnimatingRef.current = false;
            setHoppingPlayerId(null);
            moveFinishedRef.current();
          }, 350);
        }
      };
      runHop();
    }, 820);

    return () => {
      window.clearTimeout(settleRollTimer);
      if (startHopTimer) window.clearTimeout(startHopTimer);
      if (stepTimer) window.clearTimeout(stepTimer);
      if (finishTimer) window.clearTimeout(finishTimer);
    };
  }, [lastRoll?.at, boardSize]);

  const tileTokenGroups = new Map<number, BusinessPlayerPublic[]>();
  for (const p of players) {
    if (p.bankrupt) continue;
    const posIdx = animatedPos[p.playerId] ?? p.position;
    const arr = tileTokenGroups.get(posIdx) ?? [];
    arr.push(p);
    tileTokenGroups.set(posIdx, arr);
  }

  return (
    <div className="pointer-events-none absolute inset-[2px] z-10">
      {players.map((p) => {
        if (p.bankrupt) return null;
        const posIdx = animatedPos[p.playerId] ?? p.position;
        const gridPos = gridPositionForTile(posIdx, boardSize);
        const group = tileTokenGroups.get(posIdx) ?? [p];
        const slotInGroup = Math.max(
          0,
          group.findIndex((g) => g.playerId === p.playerId)
        );
        const [ox, oy] = group.length > 1 ? TOKEN_OFFSETS[slotInGroup % 4]! : [0, 0];

        const leftPct = ((gridPos.gridColumn - 0.5) / gridDim) * 100 + ox;
        const topPct = ((gridPos.gridRow - 0.5) / gridDim) * 100 + oy;
        const isHopping = hoppingPlayerId === p.playerId;

        return (
          <div
            key={p.playerId}
            data-testid={`business-token-${p.playerId}`}
            style={{
              left: `${leftPct}%`,
              top: `${topPct}%`,
              transform: `translate(-50%, -50%) scale(${isHopping ? 1.28 : 1})`,
              transition:
                "left 240ms cubic-bezier(0.22, 1, 0.36, 1), top 240ms cubic-bezier(0.22, 1, 0.36, 1), transform 200ms ease-out",
            }}
            className="absolute will-change-[left,top,transform]"
          >
            <div className="relative">
              {p.isTurn && (
                <span
                  style={{ backgroundColor: p.tokenColor }}
                  className="absolute -inset-1 rounded-full animate-ping opacity-55"
                />
              )}
              <div
                style={{
                  borderColor: p.tokenColor,
                  backgroundColor: p.tokenColor,
                  boxShadow:
                    "0 2px 6px rgba(0,0,0,0.55), 0 0 0 1px rgba(255,255,255,0.92)",
                }}
                className={`relative flex items-center justify-center rounded-full border-[2px] overflow-hidden ${
                  boardSize === 40
                    ? "w-3.5 h-3.5 sm:w-5 sm:h-5"
                    : "w-4.5 h-4.5 sm:w-6 sm:h-6"
                }`}
              >
                <PlayerAvatar
                  avatarId={p.avatarId}
                  initials={p.nickname.slice(0, 2).toUpperCase()}
                  size="xs"
                  animated={false}
                  className="!w-full !h-full !border-0 !shadow-none !bg-transparent !text-white !text-[7px] sm:!text-[9px]"
                />
              </div>
            </div>
          </div>
        );
      })}
      {/* Small numeric overlap indicator whenever 2+ players share a tile */}
      {Array.from(tileTokenGroups.entries()).map(([posIdx, group]) => {
        if (group.length <= 1) return null;
        const gridPos = gridPositionForTile(posIdx, boardSize);
        const leftPct = ((gridPos.gridColumn - 0.5) / gridDim) * 100 + 2.4;
        const topPct = ((gridPos.gridRow - 0.5) / gridDim) * 100 - 2.4;
        return (
          <span
            key={`overlap-${posIdx}`}
            data-testid={`tile-overlap-${posIdx}`}
            style={{ left: `${leftPct}%`, top: `${topPct}%`, transform: "translate(-50%, -50%)" }}
            className="absolute z-20 px-1 py-[0.5px] rounded-full bg-slate-950/90 text-white border border-white/85 text-[7.5px] sm:text-[9px] font-black font-mono-tabular leading-tight shadow"
          >
            ×{group.length}
          </span>
        );
      })}
    </div>
  );
});

export function BusinessPlay({ room, sendAction }: GamePlayProps) {
  const { leaveRoom, getServerNow } = useSocket();
  const { soundOn, toggleSound, unlockAudio, playSound } = useSound();
  const game = (room.gameView as BusinessView | null | undefined) ?? null;

  const [selectedTileIdx, setSelectedTileIdx] = useState<number | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [resignConfirm, setResignConfirm] = useState(false);
  const [feedOpen, setFeedOpen] = useState(false);
  const [howToOpen, setHowToOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isRollingDice, setIsRollingDice] = useState(false);
  const [rollSubmitting, setRollSubmitting] = useState(false);
  const [isAnimatingMove, setIsAnimatingMove] = useState(false);
  const [passingStartBanner, setPassingStartBanner] = useState<string | null>(null);
  const [tradeSuccessBanner, setTradeSuccessBanner] = useState<string | null>(null);
  const [boughtBanner, setBoughtBanner] = useState<string | null>(null);
  const [resolvedCardBanner, setResolvedCardBanner] = useState<{
    id: string;
    deck: "Chance" | "Community Chest";
    drawerName: string;
    text: string;
    rewardLabel: string;
    outcomeTone: "gain" | "loss" | "move" | "jail" | "neutral";
  } | null>(null);
  const [rentPaidBanner, setRentPaidBanner] = useState<NonNullable<BusinessView["lastRentPaid"]> | null>(
    null
  );
  const [cashDeltas, setCashDeltas] = useState<Record<string, CashDeltaBadge>>({});

  const prevRollAtRef = useRef<number>(game?.lastRoll?.at ?? 0);
  const prevTopFeedIdRef = useRef<string | null>(null);
  const prevCashRef = useRef<Record<string, number>>({});
  const playSoundRef = useRef(playSound);
  playSoundRef.current = playSound;
  const autoOpenedBuyTileRef = useRef<number | null>(null);
  const lastResolvedCardKeyRef = useRef<string | null>(null);
  const lastRentPaidIdRef = useRef<string | null>(null);
  const transientTimersRef = useRef<Set<number>>(new Set());

  // Clean up all transient UI timers only on unmount so state updates never cancel an active fade-out
  useEffect(() => {
    const timers = transientTimersRef.current;
    return () => {
      for (const id of timers) window.clearTimeout(id);
      timers.clear();
    };
  }, []);

  // Synchronous on-frame detection so Render #1 NEVER flashes settled dice or Buy/Chance modal before rolling!
  const isNewPendingRoll = Boolean(
    game?.lastRoll && game.lastRoll.at !== prevRollAtRef.current
  );
  const effectiveRollingDice = isRollingDice || isNewPendingRoll;
  const effectiveAnimatingMove = isAnimatingMove || isNewPendingRoll;

  const self = room.players.find((p) => p.id === room.selfId);
  const isSpectator = Boolean(self?.spectator);

  const meta =
    room.availableGames.find((g) => g.id === "business-cities") ??
    PLANNED_GAME_CATALOG.find((g) => g.id === "business-cities")!;

  // Smooth cash delta popups whenever any player's balance changes
  useEffect(() => {
    if (!game) return;
    const changes: Record<string, CashDeltaBadge> = {};
    let hasChange = false;
    for (const p of game.players) {
      const prev = prevCashRef.current[p.playerId];
      if (prev !== undefined && prev !== p.cash) {
        changes[p.playerId] = {
          id: Date.now() + Math.random(),
          amount: p.cash - prev,
        };
        hasChange = true;
      }
      prevCashRef.current[p.playerId] = p.cash;
    }
    if (hasChange) {
      setCashDeltas((cur) => ({ ...cur, ...changes }));
      const timer = window.setTimeout(() => {
        transientTimersRef.current.delete(timer);
        setCashDeltas((cur) => {
          const next = { ...cur };
          for (const pid of Object.keys(changes)) {
            if (next[pid]?.id === changes[pid]?.id) delete next[pid];
          }
          return next;
        });
      }, 1600);
      transientTimersRef.current.add(timer);
    }
  }, [game]);

  // Trade success & ticket purchase toast feed listener
  useEffect(() => {
    const topFeed = game?.feed[0];
    if (topFeed && topFeed.id !== prevTopFeedIdRef.current) {
      prevTopFeedIdRef.current = topFeed.id;
      const useRupee =
        game?.rulesMode === "monopoly" ||
        game?.rulesMode === "bankroll_in" ||
        (game?.boardSize ?? game?.tiles.length) === 40;
      const formattedText = useRupee ? topFeed.text.replace(/\$/g, "₹") : topFeed.text;
      if (topFeed.text.startsWith("Trade successful!")) {
        setTradeSuccessBanner(formattedText);
        playSoundRef.current("success");
        const timer = window.setTimeout(() => {
          transientTimersRef.current.delete(timer);
          setTradeSuccessBanner(null);
        }, 3200);
        transientTimersRef.current.add(timer);
      } else if (
        topFeed.text.includes(" bought ") ||
        (topFeed.text.includes(" won ") && topFeed.text.includes(" at auction"))
      ) {
        setBoughtBanner(formattedText);
        const timer = window.setTimeout(() => {
          transientTimersRef.current.delete(timer);
          setBoughtBanner((cur) => (cur === formattedText ? null : cur));
        }, 3800);
        transientTimersRef.current.add(timer);
      }
    }
  }, [game?.feed, game?.rulesMode, game?.boardSize, game?.tiles.length]);

  // Trigger roll sound, Pass GO toast, and animating state on new server roll
  useEffect(() => {
    if (!game?.lastRoll || game.lastRoll.at === prevRollAtRef.current) return;

    prevRollAtRef.current = game.lastRoll.at;
    const { rolledById, fromPos, toPos, value } = game.lastRoll;
    const roller = game.players.find((p) => p.playerId === rolledById);
    const boardSize = game.boardSize ?? game.tiles.length;
    const jailIdx = boardSize === 40 ? 10 : 14;

    setRollSubmitting(false);
    setIsRollingDice(true);
    setIsAnimatingMove(true);
    playSoundRef.current("dice");

    if (fromPos + value >= boardSize && toPos !== jailIdx) {
      const label = boardSize === 40 ? "GO" : "Start";
      const sym = boardSize === 40 || game.rulesMode === "bankroll_in" ? "₹" : "$";
      setPassingStartBanner(
        toPos === 0
          ? `${roller?.nickname ?? "Player"} landed on ${label} +${sym}250 (+${sym}50 bonus)!`
          : `${roller?.nickname ?? "Player"} passed ${label} +${sym}200!`
      );
      window.setTimeout(() => setPassingStartBanner(null), 2000);
    }
  }, [game?.lastRoll?.at]);

  // Keep Lucky / Chance / Community Chest card & exact reward visible in center-top strip for 10s
  useEffect(() => {
    const resolved = game?.lastResolvedCard;
    if (!resolved) return;
    const key = `${resolved.cardId}-${resolved.resolvedAt}`;
    if (lastResolvedCardKeyRef.current === key) return;
    lastResolvedCardKeyRef.current = key;
    const ageMs = Math.max(0, getServerNow() - resolved.resolvedAt);
    if (ageMs > 30_000) return;

    setResolvedCardBanner({
      id: key,
      deck: resolved.deck,
      drawerName: resolved.drawerName,
      text: resolved.text,
      rewardLabel: resolved.rewardLabel,
      outcomeTone: resolved.outcomeTone,
    });
    playSoundRef.current("notify");
    const timer = window.setTimeout(() => {
      transientTimersRef.current.delete(timer);
      setResolvedCardBanner((cur) => (cur?.id === key ? null : cur));
    }, 10_000);
    transientTimersRef.current.add(timer);
  }, [game?.lastResolvedCard?.cardId, game?.lastResolvedCard?.resolvedAt]);

  // Show who paid whom and how much on the central screen when landing on another player's property
  useEffect(() => {
    if (effectiveAnimatingMove) return;
    const rent = game?.lastRentPaid;
    if (!rent || lastRentPaidIdRef.current === rent.id) return;
    const ageMs = Math.max(0, getServerNow() - rent.at);
    if (ageMs > 7000) {
      lastRentPaidIdRef.current = rent.id;
      return;
    }
    lastRentPaidIdRef.current = rent.id;
    setRentPaidBanner(rent);
    playSoundRef.current("notify");
    const remainMs = Math.max(3000, 5500 - ageMs);
    const timer = window.setTimeout(() => {
      transientTimersRef.current.delete(timer);
      setRentPaidBanner((cur) => (cur?.id === rent.id ? null : cur));
    }, remainMs);
    transientTimersRef.current.add(timer);
  }, [game?.lastRentPaid?.id, effectiveAnimatingMove, getServerNow]);

  // Auto-open card inspector during BUY_PROMPT for the active buyer only, and close after Buy/Skip
  useEffect(() => {
    if (!game || effectiveAnimatingMove) return;
    if (
      game.phase === "BUY_PROMPT" &&
      game.pendingBuyTile !== null &&
      game.activePlayerId === room.selfId
    ) {
      if (autoOpenedBuyTileRef.current !== game.pendingBuyTile) {
        autoOpenedBuyTileRef.current = game.pendingBuyTile;
        setSelectedTileIdx(game.pendingBuyTile);
      }
    } else {
      if (autoOpenedBuyTileRef.current !== null) {
        const autoTile = autoOpenedBuyTileRef.current;
        autoOpenedBuyTileRef.current = null;
        setSelectedTileIdx((cur) => (cur === autoTile ? null : cur));
      }
      if (
        game.phase === "CARD_POPUP" ||
        game.phase === "CASH_AUCTION" ||
        game.phase === "AUCTION_SELECT" ||
        game.phase === "AUCTION_BID" ||
        game.phase === "AUCTION_REVIEW"
      ) {
        setSelectedTileIdx(null);
      }
    }
  }, [game?.phase, game?.pendingBuyTile, effectiveAnimatingMove]);

  if (!game) return null;

  const myPlayer = game.players.find((p) => p.playerId === room.selfId) ?? null;
  const activePlayer =
    game.players.find((p) => p.playerId === game.activePlayerId) ?? game.players[0]!;
  const isMyTurn = Boolean(myPlayer && !isSpectator && game.activePlayerId === room.selfId);
  const lastRoller = game.lastRoll
    ? game.players.find((p) => p.playerId === game.lastRoll!.rolledById)
    : null;

  const inspectedTile =
    selectedTileIdx !== null ? game.tiles[selectedTileIdx] ?? null : null;

  async function dispatch(type: string, payload?: unknown) {
    setErrorMsg(null);
    unlockAudio();
    if (type === "ROLL") {
      if (rollSubmitting) return;
      setRollSubmitting(true);
    }
    const res = await sendAction(type, payload);
    if (type === "ROLL") {
      setRollSubmitting(false);
    }
    if (!res.ok && res.error) {
      setErrorMsg(res.error);
      playSound("error");
    } else if (type !== "ROLL") {
      playSound("tap");
    }
  }

  function renderPlayerSlot(p: BusinessPlayerPublic, alignRight = false) {
    const showTimerBar = p.isTurn && game?.phase !== "GAME_OVER";
    const delta = cashDeltas[p.playerId];
    return (
      <div
        key={p.playerId}
        data-testid={`business-player-${p.playerId}`}
        className={`relative flex flex-col ${
          alignRight ? "items-end text-right" : "items-start text-left"
        } ${p.bankrupt ? "opacity-45 grayscale" : ""}`}
      >
        {/* Floating cash delta badge (+$200, -$100) */}
        <AnimatePresence>
          {delta && (
            <motion.span
              key={delta.id}
              initial={{ opacity: 0, y: 6, scale: 0.85 }}
              animate={{ opacity: 1, y: -18, scale: 1 }}
              exit={{ opacity: 0, y: -32 }}
              transition={{ duration: 0.65, ease: "easeOut" }}
              className={`pointer-events-none absolute -top-3 ${
                alignRight ? "right-0" : "left-0"
              } px-2 py-0.5 rounded-full text-xs font-extrabold font-mono-tabular shadow-md z-20 ${
                delta.amount >= 0
                  ? "bg-emerald-500 text-white"
                  : "bg-rose-500 text-white"
              }`}
            >
              {delta.amount >= 0
                ? `+${cur}${delta.amount}`
                : `-${cur}${Math.abs(delta.amount)}`}
            </motion.span>
          )}
        </AnimatePresence>

        {/* Yellow countdown timer bar matching screenshot */}
        <div className="h-4 flex items-center gap-1 mb-1">
          {showTimerBar && game && (
            <TurnTimerStrip
              phaseDeadlineAt={game.phaseDeadlineAt}
              phase={game.phase}
              turnTimerSec={game.turnTimerSec}
              getServerNow={getServerNow}
            />
          )}
        </div>

        <div
          className={`flex items-center gap-2 ${
            alignRight ? "flex-row-reverse" : "flex-row"
          }`}
        >
          {/* Glossy colored token disc */}
          <span
            style={{
              backgroundColor: p.tokenColor,
              boxShadow: `0 3px 10px ${p.tokenColor}66`,
            }}
            className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full border-[3px] border-white shrink-0 flex items-center justify-center relative ${
              p.isTurn ? "ring-2 ring-white/80" : ""
            }`}
          >
            <span className="w-2.5 h-2.5 rounded-full bg-white/85" />
          </span>

          {/* Circular avatar */}
          <div
            className={`rounded-full p-0.5 transition-all ${
              p.isTurn
                ? "ring-2 ring-sky-400 shadow-[0_0_12px_rgba(56,189,248,0.45)]"
                : "ring-1 ring-white/25"
            }`}
          >
            <PlayerAvatar
              initials={p.nickname.slice(0, 2).toUpperCase()}
              avatarId={p.avatarId}
              size="md"
            />
          </div>
        </div>

        {/* Name + Your Turn pill */}
        <div className="mt-1 flex items-center gap-1.5">
          {p.isTurn && (
            <span className="px-2 py-0.5 rounded-full bg-[#1d9bf0] text-white text-[10px] font-bold shadow-sm">
              {p.playerId === room.selfId ? "Your Turn" : "Turn"}
            </span>
          )}
          <span className="text-xs font-semibold text-white truncate max-w-[110px]">
            {p.nickname}
            {p.jailTurnsLeft > 0 ? " (Jail)" : ""}
          </span>
        </div>

        {/* Cash + Net worth in green brackets */}
        <div className="text-xs sm:text-sm font-bold font-mono-tabular leading-tight">
          {p.bankrupt ? (
            <span className="text-rose-400">Bankrupt</span>
          ) : (
            <>
              <span className="text-white">
                {cur}
                {p.cash.toLocaleString()}
              </span>{" "}
              <span className="text-[#6ee755]">
                ({cur}
                {p.netWorth.toLocaleString()})
              </span>
            </>
          )}
        </div>
      </div>
    );
  }

  const useCornerLayout = game.players.length >= 3;
  const topLeftPlayer = useCornerLayout ? game.players[0] : null;
  const topRightPlayer = useCornerLayout ? game.players[1] : null;
  const bottomLeftPlayers = useCornerLayout
    ? game.players[2]
      ? [game.players[2]]
      : []
    : game.players.filter((_, idx) => idx % 2 === 0);
  const bottomRightPlayers = useCornerLayout
    ? game.players[3]
      ? [game.players[3]]
      : []
    : game.players.filter((_, idx) => idx % 2 === 1);

  const isMonopoly =
    game.rulesMode === "monopoly" || (game.boardSize ?? game.tiles.length) === 40;
  const isIndianBankroll = game.rulesMode === "bankroll_in";
  const cur = isMonopoly || isIndianBankroll ? "₹" : "$";
  const formatCur = (s: string) => (isMonopoly || isIndianBankroll ? s.replace(/\$/g, "₹") : s);
  const boardSize = isMonopoly ? 40 : 28;
  const gridDim = isMonopoly ? 11 : 8;

  const showActionModalInCenter =
    !effectiveAnimatingMove &&
    (game.phase === "CARD_POPUP" ||
      (game.phase === "JAIL_DECISION" && isMyTurn) ||
      game.phase === "CASH_AUCTION" ||
      game.phase === "AUCTION_SELECT" ||
      game.phase === "AUCTION_BID" ||
      game.phase === "AUCTION_REVIEW" ||
      (inspectedTile && (inspectedTile.kind === "city" || inspectedTile.kind === "public")));

  return (
    <div className="min-h-[calc(100vh-56px)] bg-[#2c2f36] text-white py-3 px-2 sm:px-4">
      <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-[minmax(0,620px)_320px] justify-center gap-5 items-start">
        {/* Main Game Column */}
        <div className="w-full max-w-[620px] mx-auto space-y-3">
          {/* Top Bar */}
          <div className="relative flex items-center justify-between gap-2 px-1">
            <button
              type="button"
              onClick={() => leaveRoom()}
              aria-label="Leave match"
              className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center shrink-0 transition"
            >
              <ArrowLeft className="w-4 h-4 text-white" />
            </button>

            <div
              data-testid="business-goal-header"
              className="text-center text-xs sm:text-sm font-medium leading-snug"
            >
              {game.netWorthGoal > 0 ? (
                <>
                  <span className="text-[#6ee755] font-bold font-mono-tabular">
                    {cur}{game.netWorthGoal.toLocaleString()}
                  </span>{" "}
                  <span className="text-slate-100">net worth to win. </span>
                </>
              ) : (
                <span className="text-[#6ee755] font-bold">
                  {isMonopoly
                    ? "Business Game 🇮🇳 · "
                    : isIndianBankroll
                    ? "Indian Bankroll 🇮🇳 · "
                    : "Bankroll · Last Standing · "}
                </span>
              )}
              <span className="text-slate-200">
                {game.roundsLeft !== null
                  ? `Rounds left: ${game.roundsLeft}`
                  : `Round ${game.roundNumber}`}
              </span>
            </div>

            <div className="relative">
              <button
                type="button"
                aria-label="Game menu"
                onClick={() => setMenuOpen((o) => !o)}
                className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center shrink-0 transition"
              >
                <MoreVertical className="w-4 h-4 text-white" />
              </button>

              {menuOpen && (
                <div className="absolute right-0 mt-2 w-48 rounded-xl bg-[#1f2228] border border-white/15 shadow-xl py-1 z-30 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setHowToOpen(true);
                      setMenuOpen(false);
                    }}
                    className="w-full px-3 py-2 text-left hover:bg-white/10 flex items-center gap-2"
                  >
                    <HelpCircle className="w-4 h-4" /> Rules & Guide
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setFeedOpen((f) => !f);
                      setMenuOpen(false);
                    }}
                    className="w-full px-3 py-2 text-left hover:bg-white/10 flex items-center gap-2 lg:hidden"
                  >
                    <ScrollText className="w-4 h-4" /> Activity Log
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      toggleSound();
                      setMenuOpen(false);
                    }}
                    className="w-full px-3 py-2 text-left hover:bg-white/10 flex items-center gap-2"
                  >
                    {!soundOn ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                    {!soundOn ? "Unmute Sound" : "Mute Sound"}
                  </button>
                  {!isSpectator && !myPlayer?.bankrupt && game.phase !== "GAME_OVER" && (
                    <button
                      type="button"
                      data-testid="business-resign-btn"
                      onClick={() => {
                        if (!resignConfirm) {
                          setResignConfirm(true);
                          return;
                        }
                        setResignConfirm(false);
                        setMenuOpen(false);
                        void dispatch("RESIGN");
                      }}
                      className="w-full px-3 py-2 text-left text-amber-300 hover:bg-white/10 flex items-center gap-2"
                    >
                      <Flag className="w-4 h-4 shrink-0" />
                      <span>{resignConfirm ? "Confirm Resign?" : "Resign Game"}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => leaveRoom()}
                    className="w-full px-3 py-2 text-left text-rose-400 hover:bg-white/10 flex items-center gap-2"
                  >
                    <LogOut className="w-4 h-4" /> Leave Room
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Top-corner player tags when 3 or 4 players are playing */}
          {useCornerLayout && (
            <div className="flex items-end justify-between gap-2 px-1">
              <div className="min-w-0">
                {topLeftPlayer && renderPlayerSlot(topLeftPlayer, false)}
              </div>
              <div className="min-w-0">
                {topRightPlayer && renderPlayerSlot(topRightPlayer, true)}
              </div>
            </div>
          )}

          {/* Square Game Board (11x11 Classic Monopoly OR 8x8 Bankroll) */}
          <div
            className={`relative w-full aspect-square rounded-xl overflow-hidden border-2 shadow-2xl ${
              isMonopoly
                ? "border-[#1b2e21] bg-[#1b2e21]"
                : "border-slate-700/80 bg-[#3a3e47]"
            }`}
          >
            <div
              data-testid="business-board"
              className={`w-full h-full grid ${
                isMonopoly
                  ? "grid-cols-11 grid-rows-11 gap-[1.5px] p-[1.5px]"
                  : "grid-cols-8 grid-rows-8 gap-[2px] p-[2px]"
              }`}
            >
              {game.tiles.map((tile) => {
                const pos = gridPositionForTile(tile.index, boardSize);
                const isSelected = selectedTileIdx === tile.index;
                const isActiveStandingTile =
                  !effectiveAnimatingMove && activePlayer.position === tile.index;
                const isGlowingTradeTile =
                  game.phase === "AUCTION_BID" &&
                  Boolean(game.auction) &&
                  game.auction!.initiatorId !== room.selfId &&
                  !isSpectator &&
                  game.selfTradableTiles.includes(tile.index);
                const isInitiatorTradeTile =
                  game.phase === "AUCTION_SELECT" &&
                  Boolean(game.auction) &&
                  game.auction!.initiatorId === room.selfId &&
                  !isSpectator &&
                  game.selfTradableTiles.includes(tile.index);
                const isDraggableTradeTile = isGlowingTradeTile || isInitiatorTradeTile;

                return (
                  <button
                    key={tile.index}
                    type="button"
                    draggable={isDraggableTradeTile}
                    data-testid={`business-tile-${tile.index}`}
                    data-glowing-trade={isGlowingTradeTile ? "true" : undefined}
                    title={
                      isDraggableTradeTile ? "Drag into the auction box or tap to trade" : undefined
                    }
                    onDragStart={(e) => {
                      if (!isDraggableTradeTile) return;
                      e.dataTransfer.setData("text/plain", String(tile.index));
                      e.dataTransfer.effectAllowed = "move";
                    }}
                    onClick={() => {
                      if (isGlowingTradeTile) {
                        void dispatch("AUCTION_BID", { tileIndex: tile.index });
                      } else if (isInitiatorTradeTile && game.auction?.tradeBoxOpen) {
                        void dispatch("AUCTION_OFFER", { tileIndex: tile.index });
                      } else {
                        setSelectedTileIdx((prev) => (prev === tile.index ? null : tile.index));
                      }
                    }}
                    style={{ gridColumn: pos.gridColumn, gridRow: pos.gridRow }}
                    className={`relative ${
                      isMonopoly ? "bg-[#e3f1e5]" : "bg-[#f8fafc]"
                    } text-slate-900 ${
                      isMonopoly ? "rounded-[2px]" : "rounded-[4px]"
                    } flex flex-col justify-between overflow-hidden text-center transition ${
                      isDraggableTradeTile ? "cursor-grab active:cursor-grabbing " : ""
                    }${
                      isGlowingTradeTile || isInitiatorTradeTile
                        ? "ring-2 ring-amber-400 shadow-[0_0_14px_rgba(251,191,36,0.9)] animate-pulse z-10"
                        : isSelected
                        ? "ring-2 ring-sky-400 z-10"
                        : isActiveStandingTile
                        ? "ring-2 ring-amber-400/80"
                        : "hover:brightness-95"
                    }`}
                  >
                    {tile.kind === "city" && tile.color && isMonopoly ? (
                      <div
                        style={
                          tile.mortgaged
                            ? {
                                backgroundImage:
                                  "repeating-linear-gradient(-45deg, rgba(225,29,72,0.16), rgba(225,29,72,0.16) 4px, transparent 4px, transparent 8px)",
                              }
                            : undefined
                        }
                        className={`relative w-full h-full flex flex-col justify-between bg-[#e3f1e5] ${
                          tile.mortgaged ? "ring-1 ring-inset ring-rose-500/80 opacity-80" : ""
                        }`}
                      >
                        {/* Top Color Bar with Houses / Hotel */}
                        <div
                          style={{ backgroundColor: BLOCK_HEX_UI[tile.color] }}
                          className="h-[26%] w-full flex items-center justify-center gap-[1.5px] px-0.5 shrink-0 border-b border-black/15"
                        >
                          {tile.level === 5 ? (
                            <span
                              title="Hotel"
                              className="px-1 rounded-[2px] bg-rose-600 border border-white/80 text-white text-[5px] sm:text-[7px] font-black leading-none flex items-center gap-0.5 shadow-sm"
                            >
                              <Building2 className="w-2 h-2 sm:w-2.5 sm:h-2.5" />H
                            </span>
                          ) : tile.level > 0 ? (
                            Array.from({ length: tile.level }).map((_, idx) => (
                              <span
                                key={idx}
                                title={`${tile.level} house(s)`}
                                className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-t-[2px] bg-emerald-400 border border-slate-900/50 shadow-sm"
                              />
                            ))
                          ) : null}
                        </div>

                        <div className="flex-1 flex flex-col items-center justify-between px-[1px] py-[1px] sm:py-0.5">
                          <span className="text-[4.8px] sm:text-[6.8px] font-bold uppercase tracking-tighter text-slate-900 leading-[1.05] line-clamp-2">
                            {tile.name}
                          </span>
                          {tile.mortgaged ? (
                            <span className="px-1 rounded-[2px] bg-rose-600 text-white text-[4.5px] sm:text-[6px] font-black uppercase leading-tight">
                              MORT
                            </span>
                          ) : tile.ownerId ? (
                            <span
                              style={{ backgroundColor: tile.ownerColor ?? "#1e293b" }}
                              className="px-1 rounded-[2px] text-[5.5px] sm:text-[7.5px] font-extrabold font-mono-tabular text-white leading-tight shadow-sm"
                            >
                              {cur}{tile.currentRent}
                            </span>
                          ) : (
                            <span className="text-[5.5px] sm:text-[7.5px] font-bold font-mono-tabular text-slate-700 leading-none">
                              {cur}{tile.price}
                            </span>
                          )}
                        </div>
                        {tile.ownerColor && (
                          <div
                            style={{ backgroundColor: tile.ownerColor }}
                            className="h-[4px] sm:h-[5px] w-full shrink-0 border-t border-black/20"
                          />
                        )}
                      </div>
                    ) : tile.kind === "city" && tile.color ? (
                      <div
                        style={{
                          backgroundColor: BLOCK_HEX_UI[tile.color],
                          ...(tile.mortgaged
                            ? {
                                backgroundImage:
                                  "repeating-linear-gradient(-45deg, rgba(15,23,42,0.28), rgba(15,23,42,0.28) 4px, transparent 4px, transparent 8px)",
                              }
                            : {}),
                        }}
                        className={`relative w-full h-full flex flex-col items-center justify-between text-white ${
                          tile.ownerColor ? "pt-1 pb-0" : "py-1"
                        } ${
                          tile.mortgaged ? "opacity-75 ring-1 ring-inset ring-rose-400" : ""
                        }`}
                      >
                        <div className="w-full px-0.5 flex items-center justify-center">
                          {tile.mortgaged ? (
                            <span className="px-1 py-[1px] rounded bg-rose-600 text-white text-[7px] sm:text-[8.5px] font-black uppercase leading-none">
                              MORT
                            </span>
                          ) : tile.ownerId ? (
                            <span
                              style={{ backgroundColor: tile.ownerColor ?? "#1e293b" }}
                              className="px-1 py-[1px] rounded text-[7.5px] sm:text-[9px] font-extrabold font-mono-tabular text-white shadow-sm leading-none"
                            >
                              {cur}{tile.currentRent}
                            </span>
                          ) : (
                            <span className="text-[8px] sm:text-[10px] font-bold font-mono-tabular text-white/95 leading-none">
                              {cur}{tile.price}
                            </span>
                          )}
                        </div>
                        <span className="px-0.5 text-[6.8px] sm:text-[8.8px] font-extrabold uppercase tracking-tight leading-tight line-clamp-2 drop-shadow-[0_1px_1px_rgba(0,0,0,0.28)]">
                          {tile.name}
                        </span>
                        {tile.level > 0 ? (
                          <div className="flex items-center justify-center gap-[1.5px] pb-0.5">
                            {tile.level === 5 ? (
                              <span className="px-1 rounded-[2px] bg-red-600 text-white text-[6px] sm:text-[7.5px] font-black leading-none flex items-center">
                                <Building2 className="w-2 h-2" />
                              </span>
                            ) : (
                              Array.from({ length: tile.level }).map((_, idx) => (
                                <span
                                  key={idx}
                                  className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-[2px] bg-emerald-400 border border-white flex items-center justify-center"
                                />
                              ))
                            )}
                          </div>
                        ) : !tile.ownerColor ? (
                          <span className="h-[3px]" />
                        ) : null}
                        {tile.ownerColor && (
                          <div
                            style={{ backgroundColor: tile.ownerColor }}
                            className="h-[5px] sm:h-[6px] w-full shrink-0 border-t border-black/25"
                          />
                        )}
                      </div>
                    ) : tile.kind === "public" ? (
                      <div
                        style={
                          tile.mortgaged
                            ? {
                                backgroundImage:
                                  "repeating-linear-gradient(-45deg, rgba(225,29,72,0.16), rgba(225,29,72,0.16) 4px, transparent 4px, transparent 8px)",
                              }
                            : undefined
                        }
                        className={`relative w-full h-full flex flex-col items-center justify-between ${
                          tile.ownerColor ? "pt-[2px] sm:pt-1 pb-0" : "py-[2px] sm:py-1"
                        } ${
                          tile.mortgaged ? "ring-1 ring-inset ring-rose-500/80 opacity-80" : ""
                        }`}
                      >
                        <span
                          className={`px-[1px] ${
                            isMonopoly
                              ? "text-[4.6px] sm:text-[6.5px]"
                              : "text-[5.5px] sm:text-[7.5px]"
                          } font-extrabold uppercase tracking-tighter text-slate-800 leading-[1.05] line-clamp-2`}
                        >
                          {tile.name}
                        </span>
                        <PublicTileIcon tile={tile} isMonopoly={isMonopoly} />
                        {tile.mortgaged ? (
                          <span className="px-1 rounded-[2px] bg-rose-600 text-white text-[4.5px] sm:text-[6px] font-black uppercase leading-tight">
                            MORT
                          </span>
                        ) : tile.ownerId ? (
                          <span
                            style={{ backgroundColor: tile.ownerColor ?? "#1e293b" }}
                            className="px-1 py-[1px] rounded text-[5.5px] sm:text-[7.8px] font-extrabold font-mono-tabular text-white leading-none"
                          >
                            {tile.publicKind === "utility" ? "UTIL" : `${cur}${tile.currentRent}`}
                          </span>
                        ) : (
                          <span className="text-[5.5px] sm:text-[7.8px] font-bold font-mono-tabular text-slate-600 leading-none">
                            {cur}{tile.price}
                          </span>
                        )}
                        {tile.ownerColor && (
                          <div
                            style={{ backgroundColor: tile.ownerColor }}
                            className="h-[4px] sm:h-[5px] w-full shrink-0 border-t border-black/20"
                          />
                        )}
                      </div>
                    ) : tile.kind === "start" ? (
                      <div
                        className={`flex-1 flex flex-col items-center justify-center p-0.5 ${
                          isMonopoly ? "bg-[#d6ebd9]" : "bg-slate-100"
                        }`}
                      >
                        <span className="text-[5.5px] sm:text-[8px] font-black text-emerald-700">
                          +{cur}200
                        </span>
                        <span
                          className={`${
                            isMonopoly ? "text-[10px] sm:text-base text-rose-600" : "text-[7.5px] sm:text-[10px] text-slate-800"
                          } font-black uppercase leading-none`}
                        >
                          {isMonopoly ? "← GO" : "START"}
                        </span>
                      </div>
                    ) : tile.kind === "chance" ? (
                      <div
                        className={`flex-1 flex flex-col items-center justify-center p-0.5 ${
                          tile.deckKind === "Community Chest"
                            ? "bg-sky-100"
                            : isMonopoly
                            ? "bg-amber-100"
                            : "bg-slate-200"
                        }`}
                      >
                        {tile.deckKind === "Community Chest" ? (
                          <Gift className="w-3 h-3 sm:w-4 sm:h-4 text-sky-700" />
                        ) : (
                          <span
                            className={`${
                              isMonopoly ? "text-xs sm:text-base text-amber-700" : "text-base sm:text-xl text-slate-600"
                            } font-black leading-none`}
                          >
                            ?
                          </span>
                        )}
                        <span className="text-[4.6px] sm:text-[6.5px] font-bold uppercase text-slate-700 leading-tight line-clamp-2">
                          {tile.deckKind === "Community Chest"
                            ? "CHEST"
                            : isMonopoly || isIndianBankroll
                            ? "KISMAT"
                            : "LUCKY"}
                        </span>
                      </div>
                    ) : tile.kind === "tax" ? (
                      <div className="flex-1 flex flex-col items-center justify-center px-[1px] py-0.5 bg-[#e3f1e5]">
                        <Coins className="w-2.5 h-2.5 sm:w-3.5 sm:h-3.5 text-amber-600" />
                        <span className="text-[4.6px] sm:text-[6.4px] font-extrabold uppercase text-slate-800 leading-tight line-clamp-2">
                          {tile.name}
                        </span>
                        <span className="text-[5px] sm:text-[7px] font-bold font-mono-tabular text-rose-700">
                          -${tile.taxAmount}
                        </span>
                      </div>
                    ) : tile.kind === "free_parking" ? (
                      <div className="flex-1 flex flex-col items-center justify-center p-0.5 bg-[#d6ebd9]">
                        <Car className="w-3.5 h-3.5 sm:w-5 sm:h-5 text-rose-600" />
                        <span className="text-[4.5px] sm:text-[6.5px] font-black uppercase text-slate-800 leading-none">
                          PARKING
                        </span>
                      </div>
                    ) : tile.kind === "go_to_jail" ? (
                      <div className="flex-1 flex flex-col items-center justify-center p-0.5 bg-amber-100">
                        <KeyRound className="w-3 h-3 sm:w-4 sm:h-4 text-rose-700" />
                        <span className="text-[4.5px] sm:text-[6.5px] font-black uppercase text-rose-800 leading-tight">
                          GO TO JAIL
                        </span>
                      </div>
                    ) : tile.kind === "jail" ? (
                      <div
                        className={`flex-1 flex flex-col items-center justify-center p-0.5 ${
                          isMonopoly ? "bg-amber-200/80" : "bg-slate-200"
                        }`}
                      >
                        <KeyRound className="w-3 h-3 sm:w-4 sm:h-4 text-slate-800" />
                        <span className="text-[5.5px] sm:text-[8px] font-extrabold uppercase text-slate-800">
                          JAIL
                        </span>
                      </div>
                    ) : (
                      <div className="flex-1 flex flex-col items-center justify-center p-0.5 bg-amber-50">
                        <Gavel className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-700" />
                        <span className="text-[6px] sm:text-[8.5px] font-extrabold uppercase text-amber-800">
                          AUCTION
                        </span>
                      </div>
                    )}

                    {/* Animated green buildable dot */}
                    {tile.canBuild && (
                      <motion.span
                        animate={{ scale: [1, 1.35, 1] }}
                        transition={{ duration: 1.4, repeat: Infinity }}
                        title="Ready to build!"
                        className="absolute top-0.5 right-0.5 w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-full bg-emerald-400 ring-1 ring-white shadow"
                      />
                    )}
                  </button>
                );
              })}

              {/* Center Area (9x9 for Monopoly OR 6x6 for Bankroll) */}
              <div
                className={`${
                  isMonopoly
                    ? "col-start-2 col-span-9 row-start-2 row-span-9 bg-[#cde6d0]"
                    : "col-start-2 col-span-6 row-start-2 row-span-6 bg-[#cbd7df]"
                } rounded-lg text-slate-900 relative overflow-hidden flex items-center justify-center p-2 sm:p-3`}
              >
                <CenterCampusPhoto mode={isMonopoly ? "monopoly" : isIndianBankroll ? "bankroll_in" : "bankroll"} />
                {/* Center-top announcements in the space above the centerpiece photo and below top tickets */}
                <div className="absolute top-1.5 inset-x-1.5 flex flex-col items-center gap-1 z-40 pointer-events-none">
                  <AnimatePresence>
                    {passingStartBanner && (
                      <motion.div
                        key={passingStartBanner}
                        initial={{ opacity: 0, y: -10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -10 }}
                        className="flex justify-center"
                      >
                        <span className="px-2.5 py-0.5 rounded-full bg-emerald-600/95 text-white text-[10px] sm:text-xs font-extrabold shadow-md text-center">
                          {passingStartBanner}
                        </span>
                      </motion.div>
                    )}
                    {boughtBanner && (
                      <motion.div
                        key={boughtBanner}
                        data-testid="bought-ticket-banner"
                        initial={{ opacity: 0, y: -10, scale: 0.96 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -8, scale: 0.96 }}
                        transition={{ duration: 0.2, ease: "easeOut" }}
                        className="pointer-events-auto max-w-full rounded-lg bg-slate-950/92 backdrop-blur-sm border border-emerald-400/80 text-white px-2.5 py-1 shadow-xl flex items-center gap-1.5 text-[10px] sm:text-[11px] font-extrabold text-center"
                      >
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                        <span>{boughtBanner}</span>
                      </motion.div>
                    )}
                    {tradeSuccessBanner && (
                      <motion.div
                        key={tradeSuccessBanner}
                        data-testid="trade-success-banner"
                        initial={{ opacity: 0, y: -10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -10 }}
                        className="flex justify-center"
                      >
                        <span className="px-2.5 py-1 rounded-lg bg-emerald-600/95 border border-white/30 text-white text-[10px] sm:text-[11px] font-extrabold shadow-lg text-center">
                          {tradeSuccessBanner}
                        </span>
                      </motion.div>
                    )}
                    {resolvedCardBanner && game.phase !== "CARD_POPUP" && (
                      <motion.div
                        key={resolvedCardBanner.id}
                        data-testid="resolved-lucky-card-banner"
                        initial={{ opacity: 0, y: -10, scale: 0.97 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -8, scale: 0.97 }}
                        transition={{ duration: 0.2, ease: "easeOut" }}
                        className="pointer-events-auto w-full rounded-lg bg-slate-950/94 backdrop-blur-sm border border-white/25 shadow-xl overflow-hidden"
                      >
                        <div className="px-2.5 py-1.5 flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1 space-y-0.5 text-left">
                            <div className="flex flex-wrap items-center gap-1">
                              <span
                                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[8.5px] font-extrabold uppercase tracking-wider text-white ${
                                  resolvedCardBanner.deck === "Chance" ? "bg-amber-600" : "bg-sky-600"
                                }`}
                              >
                                <Gift className="w-2.5 h-2.5" />
                                {resolvedCardBanner.deck}
                              </span>
                              <span className="text-[10px] font-bold text-slate-200">
                                {resolvedCardBanner.drawerName}
                              </span>
                              <span
                                className={`inline-flex items-center px-1.5 py-0.5 rounded-full text-[9.5px] font-extrabold font-mono-tabular ${
                                  resolvedCardBanner.outcomeTone === "gain"
                                    ? "bg-emerald-500/20 text-emerald-300 border border-emerald-400/40"
                                    : resolvedCardBanner.outcomeTone === "loss" ||
                                      resolvedCardBanner.outcomeTone === "jail"
                                    ? "bg-rose-500/20 text-rose-300 border border-rose-400/40"
                                    : resolvedCardBanner.outcomeTone === "move"
                                    ? "bg-sky-500/20 text-sky-300 border border-sky-400/40"
                                    : "bg-white/10 text-slate-200 border border-white/20"
                                }`}
                              >
                                {formatCur(resolvedCardBanner.rewardLabel)}
                              </span>
                            </div>
                            <p className="text-[10px] sm:text-[11px] text-slate-100 leading-snug font-medium">
                              {formatCur(resolvedCardBanner.text)}
                            </p>
                          </div>
                          <button
                            type="button"
                            aria-label="Dismiss card result"
                            onClick={() => setResolvedCardBanner(null)}
                            className="p-0.5 rounded text-slate-400 hover:text-white hover:bg-white/10 shrink-0 transition"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                        <motion.div
                          initial={{ scaleX: 1 }}
                          animate={{ scaleX: 0 }}
                          transition={{ duration: 10, ease: "linear" }}
                          style={{ transformOrigin: "left center" }}
                          className={`h-0.5 w-full ${
                            resolvedCardBanner.deck === "Chance" ? "bg-amber-400" : "bg-sky-400"
                          }`}
                        />
                      </motion.div>
                    )}
                    {rentPaidBanner && !effectiveAnimatingMove && (
                      <motion.div
                        key={rentPaidBanner.id}
                        data-testid="rent-paid-banner"
                        initial={{ opacity: 0, y: -10, scale: 0.96 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: -8, scale: 0.96 }}
                        transition={{ duration: 0.2, ease: "easeOut" }}
                        className="pointer-events-auto flex justify-center w-full"
                      >
                        <div className="max-w-full rounded-lg bg-slate-950/92 backdrop-blur-sm border border-emerald-400/80 text-white shadow-xl overflow-hidden">
                          <div className="px-2.5 py-1.5 flex items-center gap-1.5 text-[10px] sm:text-[11px] leading-snug">
                            <div className="flex flex-wrap items-center justify-center gap-1 text-center">
                              <span className="inline-flex items-center gap-1 font-extrabold">
                                <span
                                  style={{ backgroundColor: rentPaidBanner.payerColor }}
                                  className="w-2 h-2 rounded-full border border-white inline-block"
                                />
                                {rentPaidBanner.payerName}
                              </span>
                              <span className="text-slate-300">paid</span>
                              <span className="px-1.5 py-0.5 rounded-full bg-emerald-500/25 border border-emerald-400/50 text-emerald-300 font-extrabold font-mono-tabular">
                                {cur}{rentPaidBanner.amount.toLocaleString()}
                              </span>
                              <span className="text-slate-300">to</span>
                              <span className="inline-flex items-center gap-1 font-extrabold">
                                <span
                                  style={{ backgroundColor: rentPaidBanner.ownerColor }}
                                  className="w-2 h-2 rounded-full border border-white inline-block"
                                />
                                {rentPaidBanner.ownerName}
                              </span>
                              <span className="text-slate-300">for</span>
                              <span className="font-bold text-amber-300">{rentPaidBanner.tileName}</span>
                            </div>
                            <button
                              type="button"
                              aria-label="Dismiss rent notification"
                              onClick={() => setRentPaidBanner(null)}
                              className="p-0.5 rounded text-slate-400 hover:text-white shrink-0"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                          <motion.div
                            initial={{ scaleX: 1 }}
                            animate={{ scaleX: 0 }}
                            transition={{ duration: 5.5, ease: "linear" }}
                            style={{ transformOrigin: "left center" }}
                            className="h-0.5 w-full bg-emerald-400"
                          />
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                {showActionModalInCenter ? (
                  game.phase === "CARD_POPUP" && game.pendingCard ? (
                    <motion.div
                      key={game.pendingCard.cardId}
                      initial={{ scale: 0.92, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      transition={{ duration: 0.22, ease: "easeOut" }}
                      data-testid="business-card-popup"
                      className="w-full max-w-[278px] rounded-xl bg-white border-2 border-slate-300 shadow-2xl overflow-hidden text-center z-30"
                    >
                      <div
                        className={`px-3 py-2 text-xs sm:text-sm font-extrabold uppercase tracking-wide text-white flex items-center justify-between ${
                          game.pendingCard.deck === "Chance" ? "bg-amber-600" : "bg-sky-600"
                        }`}
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <Gift className="w-3.5 h-3.5" />
                          {game.pendingCard.deck}
                        </span>
                        <span className="text-[10px] font-bold opacity-95">
                          {game.players.find((p) => p.playerId === game.pendingCard!.drawerId)
                            ?.nickname ?? activePlayer.nickname}
                        </span>
                      </div>
                      <div className="p-3.5 sm:p-4 space-y-2.5">
                        <p className="text-xs sm:text-sm font-bold text-slate-800 leading-snug">
                          {formatCur(game.pendingCard.text)}
                        </p>
                        {game.pendingCard.rewardLabel && (
                          <div className="flex justify-center">
                            <span
                              className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-extrabold font-mono-tabular ${
                                game.pendingCard.outcomeTone === "gain"
                                  ? "bg-emerald-100 text-emerald-800 border border-emerald-300"
                                  : game.pendingCard.outcomeTone === "loss" ||
                                    game.pendingCard.outcomeTone === "jail"
                                  ? "bg-rose-100 text-rose-800 border border-rose-300"
                                  : game.pendingCard.outcomeTone === "move"
                                  ? "bg-sky-100 text-sky-800 border border-sky-300"
                                  : "bg-slate-100 text-slate-700 border border-slate-300"
                              }`}
                            >
                              {formatCur(game.pendingCard.rewardLabel)}
                            </span>
                          </div>
                        )}
                        {isMyTurn ? (
                          <button
                            type="button"
                            data-testid="business-ack-card-btn"
                            onClick={() => dispatch("ACK_CARD")}
                            className="w-full min-h-[38px] rounded-lg bg-[#1d9bf0] hover:bg-sky-600 text-white text-xs font-bold shadow flex items-center justify-center gap-1"
                          >
                            <span>OK · Continue</span>
                            <span className="opacity-85 text-[11px]">
                              (
                              <PhaseSecondsSpan
                                phaseDeadlineAt={game.phaseDeadlineAt}
                                getServerNow={getServerNow}
                              />
                              )
                            </span>
                          </button>
                        ) : (
                          <p className="text-[11px] font-semibold text-slate-500 flex items-center justify-center">
                            <span>Auto-continuing in</span>
                            <PhaseSecondsSpan
                              phaseDeadlineAt={game.phaseDeadlineAt}
                              getServerNow={getServerNow}
                            />
                          </p>
                        )}
                      </div>
                    </motion.div>
                  ) : game.phase === "JAIL_DECISION" && isMyTurn ? (
                    <motion.div
                      key="jail-decision-modal"
                      initial={{ scale: 0.9, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      transition={{ duration: 0.22, ease: "easeOut" }}
                      data-testid="business-jail-modal"
                      className="w-full max-w-[272px] rounded-xl bg-white border-2 border-amber-400 shadow-2xl overflow-hidden text-center"
                    >
                      <div className="px-3 py-2 bg-slate-900 text-white text-xs sm:text-sm font-extrabold uppercase tracking-wide flex items-center justify-between">
                        <span className="inline-flex items-center gap-1.5">
                          <KeyRound className="w-3.5 h-3.5 text-amber-400" />
                          In Jail
                        </span>
                        <span className="text-[10px] font-bold text-amber-300">
                          {myPlayer?.jailTurnsLeft ?? 0} skip{(myPlayer?.jailTurnsLeft ?? 0) === 1 ? "" : "s"} left
                        </span>
                      </div>
                      <div className="p-3.5 space-y-2.5 text-slate-800">
                        <p className="text-xs font-semibold leading-snug">
                          Pay{" "}
                          <span className="font-extrabold text-sky-700">
                            {cur}{game.jailBailCost ?? (isMonopoly ? 50 : 150)}
                          </span>{" "}
                          to get out and roll now, or skip your turn (3 skips max).
                        </p>
                        <div className="flex flex-col gap-1.5">
                          <button
                            type="button"
                            disabled={(myPlayer?.cash ?? 0) < (game.jailBailCost ?? (isMonopoly ? 50 : 150))}
                            onClick={() => dispatch("PAY_JAIL")}
                            className="w-full min-h-[38px] px-3 py-1.5 rounded-lg bg-[#1d9bf0] hover:bg-sky-500 disabled:opacity-45 text-white text-xs font-extrabold shadow-sm transition"
                          >
                            Pay {cur}{game.jailBailCost ?? (isMonopoly ? 50 : 150)} &amp; Roll
                          </button>
                          {(myPlayer?.jailCardsCount ?? 0) > 0 && (
                            <button
                              type="button"
                              onClick={() => dispatch("USE_JAIL_CARD")}
                              className="w-full min-h-[36px] px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold shadow-sm transition"
                            >
                              Use Get Out of Jail Free Card
                            </button>
                          )}
                          {isMonopoly && (
                            <button
                              type="button"
                              onClick={() => dispatch("ROLL")}
                              className="w-full min-h-[34px] px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-extrabold transition"
                            >
                              Roll for Doubles
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => dispatch("WAIT_JAIL")}
                            className="w-full min-h-[34px] px-3 py-1.5 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs font-bold transition"
                          >
                            Skip Turn ({myPlayer?.jailTurnsLeft ?? 0} left)
                          </button>
                        </div>
                      </div>
                    </motion.div>
                  ) : (game.phase === "AUCTION_SELECT" ||
                      game.phase === "AUCTION_BID" ||
                      game.phase === "AUCTION_REVIEW") &&
                    game.auction ? (
                    <TicketTradingBox
                      phase={game.phase}
                      currency={cur}
                      auction={game.auction}
                      tiles={game.tiles}
                      players={game.players}
                      selfId={room.selfId}
                      isSpectator={isSpectator}
                      selfTradableTiles={game.selfTradableTiles}
                      phaseDeadlineAt={game.phaseDeadlineAt}
                      getServerNow={getServerNow}
                      onOpenBox={() => dispatch("OPEN_TRADE_BOX")}
                      onOfferTile={(tileIndex) => dispatch("AUCTION_OFFER", { tileIndex })}
                      onRemoveOffer={() => dispatch("AUCTION_REMOVE_OFFER")}
                      onSubmitBid={(tileIndex) => dispatch("AUCTION_BID", { tileIndex })}
                      onWithdrawBid={() => dispatch("AUCTION_WITHDRAW_BID")}
                      onPassBid={() => dispatch("AUCTION_PASS_BID")}
                      onSelectTarget={(bidderId) =>
                        dispatch("AUCTION_SELECT_TARGET", { bidderId })
                      }
                      onConfirmTrade={(bidderId) => dispatch("AUCTION_ACCEPT", { bidderId })}
                      onCancel={() => dispatch("AUCTION_CANCEL")}
                    />
                  ) : game.phase === "CASH_AUCTION" && game.cashAuction ? (
                    (() => {
                      const auc = game.cashAuction;
                      const aucTile = game.tiles[auc.tileIndex]!;
                      const hasPassed = auc.passedIds.includes(room.selfId);
                      const isHighBidder = auc.highestBidderId === room.selfId;
                      const highBidder = game.players.find((p) => p.playerId === auc.highestBidderId);
                      const minBid = auc.highestBid === 0 ? 10 : auc.highestBid + 1;
                      const myCash = myPlayer?.cash ?? 0;

                      return (
                        <div
                          data-testid="business-cash-auction-panel"
                          className="w-[92%] max-w-[270px] rounded-xl bg-white border border-black/20 shadow-xl overflow-hidden text-center z-20"
                        >
                          <div
                            style={{
                              backgroundColor: aucTile.color
                                ? BLOCK_HEX_UI[aucTile.color] ?? "#334155"
                                : "#334155",
                            }}
                            className="px-3 py-2 text-white flex items-center justify-between text-xs font-extrabold uppercase"
                          >
                            <span className="truncate">{aucTile.name}</span>
                            <PhaseSecondsSpan
                              phaseDeadlineAt={game.phaseDeadlineAt}
                              getServerNow={getServerNow}
                            />
                          </div>
                          <div className="p-3 space-y-2.5">
                            <div className="text-[11px] text-slate-500">
                              Bank Auction (List {cur}{aucTile.price})
                            </div>
                            <div className="py-1.5 px-2 rounded-lg bg-slate-100 font-mono-tabular">
                              <div className="text-xs text-slate-500">Highest Bid</div>
                              <div className="text-lg font-black text-emerald-700">
                                {auc.highestBid > 0 ? `${cur}${auc.highestBid}` : "No Bids Yet"}
                              </div>
                              {highBidder && (
                                <div className="text-[11px] font-sans font-semibold text-slate-700">
                                  Leading: {highBidder.playerId === room.selfId ? "You" : highBidder.nickname}
                                </div>
                              )}
                            </div>

                            {!isSpectator && !myPlayer?.bankrupt && !hasPassed ? (
                              isHighBidder ? (
                                <div className="text-xs font-bold text-emerald-700 py-1">
                                  You hold the top bid! Waiting on others…
                                </div>
                              ) : (
                                <div className="space-y-1.5">
                                  <div className="grid grid-cols-3 gap-1.5">
                                    {[minBid, minBid + 5, minBid + 20].map((amt) => (
                                      <button
                                        key={amt}
                                        type="button"
                                        disabled={myCash < amt}
                                        onClick={() => dispatch("CASH_BID", { amount: amt })}
                                        className="min-h-[34px] rounded-md bg-[#1d9bf0] hover:bg-sky-600 disabled:opacity-40 text-white text-xs font-extrabold font-mono-tabular"
                                      >
                                        {cur}{amt}
                                      </button>
                                    ))}
                                  </div>
                                  <button
                                    type="button"
                                    data-testid="business-cash-pass-btn"
                                    onClick={() => dispatch("CASH_PASS")}
                                    className="w-full min-h-[32px] rounded-md bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs font-bold"
                                  >
                                    Pass Auction
                                  </button>
                                </div>
                              )
                            ) : (
                              <div className="text-xs text-slate-500">
                                {hasPassed ? "You passed this auction." : "Auction in progress…"}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })()
                  ) : (
                    inspectedTile && (
                      <TileCardPanel
                        tile={inspectedTile}
                        rulesMode={isMonopoly ? "monopoly" : "bankroll"}
                        currency={cur}
                        selfId={room.selfId}
                        isMyTurn={isMyTurn}
                        isBuyPromptForThisTile={
                          game.phase === "BUY_PROMPT" && game.pendingBuyTile === inspectedTile.index
                        }
                        canAffordBuy={Boolean(myPlayer && myPlayer.cash >= inspectedTile.price)}
                        onBuy={() => dispatch("BUY")}
                        onSkipBuy={() => dispatch("SKIP_BUY")}
                        onBuild={() => dispatch("BUILD", { tileIndex: inspectedTile.index })}
                        onSellBuilding={() =>
                          dispatch("SELL_BUILDING", { tileIndex: inspectedTile.index })
                        }
                        onSellProperty={() =>
                          dispatch("SELL_PROPERTY", { tileIndex: inspectedTile.index })
                        }
                        onMortgage={() => dispatch("MORTGAGE", { tileIndex: inspectedTile.index })}
                        onUnmortgage={() =>
                          dispatch("UNMORTGAGE", { tileIndex: inspectedTile.index })
                        }
                        onClose={() => setSelectedTileIdx(null)}
                      />
                    )
                  )
                ) : (
                  <div className="relative w-full h-full flex flex-col items-center justify-center text-center gap-2">
                    {game.lastRoll && (
                      <div className="relative z-10 mt-auto mb-2 sm:mb-4">
                        <AnimatedDice
                          value={game.lastRoll.value}
                          dice={game.lastRoll.dice}
                          isDoubles={game.lastRoll.isDoubles}
                          twoDice={isMonopoly}
                          rolling={effectiveRollingDice}
                          rollKey={game.lastRoll.at}
                          rollerName={lastRoller?.nickname}
                          compact={isMonopoly}
                        />
                      </div>
                    )}
                    {!game.lastRoll && (
                      <p className="relative z-10 mt-auto mb-2 sm:mb-4 text-[10px] sm:text-[11px] font-semibold text-slate-800 bg-white/85 backdrop-blur-sm px-2.5 py-0.5 rounded-full shadow">
                        Tap any property to inspect rent or build
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Smooth GPU Floating Player Token Dots Layer */}
            <BusinessTokensLayer
              players={game.players}
              lastRoll={game.lastRoll}
              boardSize={boardSize}
              gridDim={gridDim}
              onPieceSound={() => playSoundRef.current("piece")}
              onDiceSettled={() => setIsRollingDice(false)}
              onMoveFinished={() => setIsAnimatingMove(false)}
            />
          </div>

          {errorMsg && (
            <div className="rounded-lg bg-rose-500/20 border border-rose-400/50 px-3 py-1.5 text-xs text-rose-200 text-center">
              {errorMsg}
            </div>
          )}

          {/* Bottom Area: Corner Player Panels + Big Blue Action Button */}
          <div className="pt-1 flex items-center justify-between gap-2 sm:gap-4">
            <div className="flex flex-col gap-3 min-w-0">
              {bottomLeftPlayers.map((p) => renderPlayerSlot(p, false))}
            </div>

            {/* Center Primary Blue Action Cluster */}
            <div className="flex flex-col items-center gap-1.5 shrink-0">
              {isMyTurn && game.phase === "ROLL" && !effectiveAnimatingMove && (
                <>
                  <button
                    type="button"
                    data-testid="business-roll-btn"
                    disabled={rollSubmitting}
                    onClick={() => dispatch("ROLL")}
                    className={`min-w-[122px] sm:min-w-[144px] min-h-[52px] px-5 py-3 rounded-xl active:scale-95 disabled:opacity-75 font-extrabold tracking-wide shadow-lg transition ${
                      game.bonusRollPending
                        ? "bg-amber-400 hover:bg-amber-300 text-slate-950 text-sm sm:text-base"
                        : "bg-[#1d9bf0] hover:bg-sky-500 text-white text-base"
                    }`}
                  >
                    {rollSubmitting
                      ? "ROLLING…"
                      : game.bonusRollPending
                      ? isMonopoly
                        ? "DOUBLES · ROLL AGAIN"
                        : "ROLL 6 AGAIN"
                      : "ROLL"}
                  </button>
                </>
              )}

              {isMyTurn && game.phase === "JAIL_DECISION" && !effectiveAnimatingMove && (
                <div className="flex flex-col items-center gap-1.5">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                    In Jail · {myPlayer?.jailTurnsLeft ?? 0} skip
                    {(myPlayer?.jailTurnsLeft ?? 0) === 1 ? "" : "s"} left
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={(myPlayer?.cash ?? 0) < (game.jailBailCost ?? (isMonopoly ? 50 : 150))}
                      onClick={() => dispatch("PAY_JAIL")}
                      className="min-h-[40px] px-3 py-1.5 rounded-xl bg-[#1d9bf0] hover:bg-sky-500 disabled:opacity-45 text-white text-xs font-bold"
                    >
                      Pay {cur}{game.jailBailCost ?? (isMonopoly ? 50 : 150)}
                    </button>
                    {(myPlayer?.jailCardsCount ?? 0) > 0 && (
                      <button
                        type="button"
                        onClick={() => dispatch("USE_JAIL_CARD")}
                        className="min-h-[40px] px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold"
                      >
                        Use Card
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    {isMonopoly && (
                      <button
                        type="button"
                        onClick={() => dispatch("ROLL")}
                        className="min-h-[34px] px-2.5 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-[11px] font-extrabold"
                      >
                        Roll Doubles
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => dispatch("WAIT_JAIL")}
                      className="min-h-[34px] px-3 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-semibold"
                    >
                      Skip Turn
                    </button>
                  </div>
                </div>
              )}

              {isMyTurn && game.phase === "NEGATIVE_CASH" && !effectiveAnimatingMove && (
                <div className="px-3 py-2 rounded-xl bg-rose-600/90 text-white text-xs font-bold text-center max-w-[155px]">
                  Negative cash! Tap owned tiles to sell buildings or mortgage.
                </div>
              )}

              {(effectiveAnimatingMove ||
                !isMyTurn ||
                (game.phase !== "ROLL" &&
                  game.phase !== "POST_ACTION" &&
                  game.phase !== "JAIL_DECISION" &&
                  game.phase !== "NEGATIVE_CASH")) && (
                <div className="min-w-[122px] min-h-[48px] px-4 py-2 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center text-xs font-bold text-slate-200 text-center">
                  {effectiveAnimatingMove
                    ? "Moving…"
                    : isSpectator
                    ? "Spectating"
                    : game.phase === "BUY_PROMPT"
                    ? "Buy / Auction"
                    : game.phase === "CASH_AUCTION"
                    ? "Bank Auction"
                    : game.phase === "CARD_POPUP"
                    ? "Draw Card"
                    : game.phase.startsWith("AUCTION")
                    ? "Auction"
                    : `${activePlayer.nickname}'s Turn`}
                </div>
              )}
            </div>

            <div className="flex flex-col gap-3 min-w-0">
              {bottomRightPlayers.map((p) => renderPlayerSlot(p, true))}
            </div>
          </div>

          {/* Mobile Owned Colored Tickets Strip */}
          {game.tiles.some((t) => t.ownerId === room.selfId) && (
            <div className="lg:hidden rounded-xl bg-[#20232a] border border-white/10 p-2.5 space-y-2">
              <div className="text-[10px] font-mono-tabular uppercase tracking-wider text-slate-300 font-semibold">
                Your Tickets
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {game.tiles
                  .filter((t) => t.ownerId === room.selfId)
                  .map((t) => (
                    <PortfolioMiniTicket
                      key={t.index}
                      tile={t}
                      cur={cur}
                      onClick={() => setSelectedTileIdx(t.index)}
                    />
                  ))}
              </div>
            </div>
          )}

          {/* Mobile expandable transaction feed */}
          {feedOpen && (
            <div className="lg:hidden rounded-xl bg-[#1f2228] border border-white/10 p-3 space-y-2">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-300">
                Transaction Feed
              </div>
              <div className="max-h-40 overflow-y-auto space-y-1 text-xs text-slate-300">
                {game.feed.map((f) => (
                  <div key={f.id} className="border-b border-white/5 pb-1">
                    {formatCur(f.text)}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Desktop Side Feed & Quick Properties Panel */}
        <aside className="hidden lg:flex flex-col gap-4 sticky top-4">
          <div className="rounded-2xl bg-[#20232a] border border-white/10 p-4 space-y-3">
            <div className="flex items-center justify-between text-xs font-mono-tabular uppercase tracking-wider text-slate-300 font-semibold">
              <span className="inline-flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[#6ee755]" /> Your Portfolio
              </span>
              <span>
                {myPlayer ? `${cur}${myPlayer.cash.toLocaleString()}` : "Spectator"}
              </span>
            </div>
            {isMonopoly &&
              game.housesRemaining !== undefined &&
              game.hotelsRemaining !== undefined && (
                <div className="flex items-center justify-between text-[10px] font-mono-tabular text-slate-400 bg-white/5 rounded-lg px-2.5 py-1">
                  <span>Bank Supply</span>
                  <span>
                    {game.housesRemaining} Houses · {game.hotelsRemaining} Hotels
                  </span>
                </div>
              )}
            <div className="max-h-56 overflow-y-auto">
              {game.tiles.filter((t) => t.ownerId === room.selfId).length === 0 ? (
                <p className="text-xs text-slate-400">
                  No properties owned yet. Land on cities or public hubs to buy!
                </p>
              ) : (
                <div className="grid grid-cols-3 gap-2 pr-0.5">
                  {game.tiles
                    .filter((t) => t.ownerId === room.selfId)
                    .map((t) => (
                      <PortfolioMiniTicket
                        key={t.index}
                        tile={t}
                        cur={cur}
                        onClick={() => setSelectedTileIdx(t.index)}
                      />
                    ))}
                </div>
              )}
            </div>
          </div>

          <div className="rounded-2xl bg-[#20232a] border border-white/10 p-4 space-y-3">
            <div className="text-xs font-mono-tabular uppercase tracking-wider text-slate-300 font-semibold">
              Transaction Feed
            </div>
            <div className="max-h-72 overflow-y-auto space-y-2 text-xs text-slate-300">
              {game.feed.map((f) => (
                <div key={f.id} className="border-b border-white/5 pb-1.5 leading-relaxed">
                  {formatCur(f.text)}
                </div>
              ))}
            </div>
          </div>
        </aside>
      </div>

      <HowToPlayModal
        open={howToOpen}
        onClose={() => setHowToOpen(false)}
        gameName={meta.name}
        info={meta.howToPlay}
      />
    </div>
  );
}
