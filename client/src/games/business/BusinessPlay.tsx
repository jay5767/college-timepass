import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Anchor,
  ArrowLeft,
  Building2,
  Car,
  Clock,
  Coins,
  Droplets,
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
  Zap,
} from "lucide-react";
import { PLANNED_GAME_CATALOG } from "@ctp/shared";
import type { GamePlayProps } from "../../registry/GameRegistry";
import { useSocket } from "../../context/SocketContext";
import { useSound } from "../../context/SoundContext";
import { PlayerAvatar } from "../../components/PlayerAvatar";
import { HowToPlayModal } from "../../components/HowToPlayModal";
import { AnimatedDice } from "./AnimatedDice";
import { CenterCityHallSvg, CenterMonopolyArt } from "./CenterArt";
import {
  BLOCK_HEX_UI,
  TileCardPanel,
  type BusinessTilePublic,
} from "./TileCardPanel";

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
  rulesMode?: "monopoly" | "bankroll";
  boardSize?: 28 | 40;
  jailBailCost?: number;
  phase:
    | "JAIL_DECISION"
    | "ROLL"
    | "BUY_PROMPT"
    | "CASH_AUCTION"
    | "CARD_POPUP"
    | "AUCTION_SELECT"
    | "AUCTION_BID"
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
  } | null;
  auction: {
    initiatorId: string;
    offeredTileIndex: number | null;
    proposals: Array<{ bidderId: string; tileIndex: number }>;
    offerDeadlineAt: number | null;
  } | null;
  cashAuction?: {
    tileIndex: number;
    highestBid: number;
    highestBidderId: string | null;
    passedIds: string[];
    eligibleIds: string[];
    deadlineAt: number;
  } | null;
  selfTradableTiles: number[];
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
  [-1.7, -1.7],
  [1.7, -1.7],
  [-1.7, 1.7],
  [1.7, 1.7],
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

export function BusinessPlay({ room, sendAction }: GamePlayProps) {
  const { leaveRoom, getServerNow } = useSocket();
  const { soundOn, toggleSound, playSound } = useSound();
  const game = (room.gameView as BusinessView | null | undefined) ?? null;

  const [selectedTileIdx, setSelectedTileIdx] = useState<number | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [feedOpen, setFeedOpen] = useState(false);
  const [howToOpen, setHowToOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [timeProgress, setTimeProgress] = useState(1);
  const [secondsLeft, setSecondsLeft] = useState(30);
  const [animatedPos, setAnimatedPos] = useState<Record<string, number>>({});
  const [hoppingPlayerId, setHoppingPlayerId] = useState<string | null>(null);
  const [isRollingDice, setIsRollingDice] = useState(false);
  const [isAnimatingMove, setIsAnimatingMove] = useState(false);
  const [passingStartBanner, setPassingStartBanner] = useState<string | null>(null);
  const [cashDeltas, setCashDeltas] = useState<Record<string, CashDeltaBadge>>({});
  const [selectedBidTile, setSelectedBidTile] = useState<number | null>(null);

  const prevRollAtRef = useRef<number>(0);
  const prevCashRef = useRef<Record<string, number>>({});
  const isAnimatingMoveRef = useRef<boolean>(false);
  const hoppingPlayerIdRef = useRef<string | null>(null);
  const autoOpenedBuyTileRef = useRef<number | null>(null);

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
        setCashDeltas((cur) => {
          const next = { ...cur };
          for (const pid of Object.keys(changes)) {
            if (next[pid]?.id === changes[pid]?.id) delete next[pid];
          }
          return next;
        });
      }, 1500);
      return () => window.clearTimeout(timer);
    }
  }, [game]);

  // Sync initial positions & non-roll teleports (cards/jail) when not actively hopping
  useEffect(() => {
    if (!game || isAnimatingMoveRef.current) return;
    setAnimatedPos((prev) => {
      const next: Record<string, number> = { ...prev };
      let changed = false;
      for (const p of game.players) {
        if (next[p.playerId] === undefined) {
          next[p.playerId] = p.position;
          changed = true;
        } else if (
          p.playerId !== hoppingPlayerIdRef.current &&
          (!game.lastRoll || game.lastRoll.at === prevRollAtRef.current) &&
          next[p.playerId] !== p.position
        ) {
          next[p.playerId] = p.position;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [game]);

  // Sequenced Roll -> Tumble Die -> Tile-by-Tile Smooth Token Hop -> Settle (keyed strictly by roll timestamp!)
  useEffect(() => {
    if (!game?.lastRoll || game.lastRoll.at === prevRollAtRef.current) return;

    prevRollAtRef.current = game.lastRoll.at;
    const { rolledById, fromPos, toPos, value } = game.lastRoll;
    const roller = game.players.find((p) => p.playerId === rolledById);
    const boardSize = game.boardSize ?? game.tiles.length;
    const jailIdx = boardSize === 40 ? 10 : 14;

    isAnimatingMoveRef.current = true;
    hoppingPlayerIdRef.current = rolledById;
    setIsRollingDice(true);
    setIsAnimatingMove(true);
    setHoppingPlayerId(rolledById);

    if (fromPos + value >= boardSize && toPos !== jailIdx) {
      setPassingStartBanner(
        `${roller?.nickname ?? "Player"} passed ${boardSize === 40 ? "GO" : "Start"} +$200!`
      );
      window.setTimeout(() => setPassingStartBanner(null), 1800);
    }

    const steps: number[] = [];
    for (let s = 1; s <= value; s++) {
      steps.push((fromPos + s) % boardSize);
    }
    if (steps.length === 0 || steps[steps.length - 1] !== toPos) {
      steps.push(toPos);
    }

    let stepTimer: number | undefined;
    let finishTimer: number | undefined;
    const settleRollTimer = window.setTimeout(() => {
      setIsRollingDice(false);
      let stepIdx = 0;
      const runHop = () => {
        const pos = steps[stepIdx];
        if (pos !== undefined) {
          setAnimatedPos((prev) => ({ ...prev, [rolledById]: pos }));
          playSound("tick");
        }
        stepIdx += 1;
        if (stepIdx < steps.length) {
          stepTimer = window.setTimeout(runHop, steps.length > 6 ? 75 : 105);
        } else {
          finishTimer = window.setTimeout(() => {
            setAnimatedPos((prev) => ({ ...prev, [rolledById]: toPos }));
            hoppingPlayerIdRef.current = null;
            isAnimatingMoveRef.current = false;
            setHoppingPlayerId(null);
            setIsAnimatingMove(false);
          }, 140);
        }
      };
      runHop();
    }, 360);

    return () => {
      window.clearTimeout(settleRollTimer);
      if (stepTimer) window.clearTimeout(stepTimer);
      if (finishTimer) window.clearTimeout(finishTimer);
    };
  }, [game?.lastRoll?.at, playSound]);

  // Countdown progress bar timer
  useEffect(() => {
    if (!game) return;
    const totalMs =
      game.phase === "AUCTION_BID"
        ? 15_000
        : game.phase === "CASH_AUCTION"
        ? 12_000
        : Math.max(5_000, (game.turnTimerSec || 30) * 1000);
    const update = () => {
      const remMs = Math.max(0, game.phaseDeadlineAt - getServerNow());
      setSecondsLeft(Math.ceil(remMs / 1000));
      setTimeProgress(Math.max(0, Math.min(1, remMs / totalMs)));
    };
    update();
    const id = setInterval(update, 150);
    return () => clearInterval(id);
  }, [game?.phaseDeadlineAt, game?.phase, game?.turnTimerSec, getServerNow]);

  // Auto-open card inspector during BUY_PROMPT after token finishes hopping, and close after Buy/Skip
  useEffect(() => {
    if (!game || isAnimatingMove) return;
    if (game.phase === "BUY_PROMPT" && game.pendingBuyTile !== null) {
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
        game.phase === "AUCTION_BID"
      ) {
        setSelectedTileIdx(null);
      }
    }
  }, [game?.phase, game?.pendingBuyTile, isAnimatingMove]);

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
    if (type === "ROLL") {
      setIsRollingDice(true);
    }
    const res = await sendAction(type, payload);
    if (!res.ok && res.error) {
      setIsRollingDice(false);
      setErrorMsg(res.error);
      playSound("error");
    } else {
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
              {delta.amount >= 0 ? `+$${delta.amount}` : `-$${Math.abs(delta.amount)}`}
            </motion.span>
          )}
        </AnimatePresence>

        {/* Yellow countdown timer bar matching screenshot */}
        <div className="h-4 flex items-center gap-1 mb-1">
          {showTimerBar && (
            <>
              <Clock className="w-3.5 h-3.5 text-slate-200" />
              <div className="w-16 h-2 rounded-full bg-black/45 overflow-hidden border border-white/15">
                <div
                  style={{ width: `${Math.round(timeProgress * 100)}%` }}
                  className="h-full bg-amber-400 transition-[width] duration-150"
                />
              </div>
              <span className="text-[10px] font-mono-tabular text-amber-300">
                {secondsLeft}s
              </span>
            </>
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

        {/* Cash in white + Net worth in green brackets */}
        <div className="text-xs sm:text-sm font-bold font-mono-tabular leading-tight">
          {p.bankrupt ? (
            <span className="text-rose-400">Bankrupt</span>
          ) : (
            <>
              <span className="text-white">${p.cash.toLocaleString()}</span>{" "}
              <span className="text-[#6ee755]">(${p.netWorth.toLocaleString()})</span>
            </>
          )}
        </div>
      </div>
    );
  }

  const leftPlayers = game.players.filter((_, idx) => idx % 2 === 0);
  const rightPlayers = game.players.filter((_, idx) => idx % 2 === 1);

  // Group living players per tile so overlapping tokens offset cleanly
  const tileTokenGroups = new Map<number, BusinessPlayerPublic[]>();
  for (const p of game.players) {
    if (p.bankrupt) continue;
    const posIdx = animatedPos[p.playerId] ?? p.position;
    const arr = tileTokenGroups.get(posIdx) ?? [];
    arr.push(p);
    tileTokenGroups.set(posIdx, arr);
  }

  const isMonopoly =
    game.rulesMode === "monopoly" || (game.boardSize ?? game.tiles.length) === 40;
  const boardSize = isMonopoly ? 40 : 28;
  const gridDim = isMonopoly ? 11 : 8;

  const showActionModalInCenter =
    !isAnimatingMove &&
    (game.phase === "CARD_POPUP" ||
      game.phase === "CASH_AUCTION" ||
      game.phase === "AUCTION_SELECT" ||
      game.phase === "AUCTION_BID" ||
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
                    ${game.netWorthGoal.toLocaleString()}
                  </span>{" "}
                  <span className="text-slate-100">net worth to win. </span>
                </>
              ) : (
                <span className="text-[#6ee755] font-bold">Classic Monopoly · </span>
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
                  (animatedPos[activePlayer.playerId] ?? activePlayer.position) === tile.index;

                return (
                  <button
                    key={tile.index}
                    type="button"
                    data-testid={`business-tile-${tile.index}`}
                    onClick={() =>
                      setSelectedTileIdx((prev) => (prev === tile.index ? null : tile.index))
                    }
                    style={{ gridColumn: pos.gridColumn, gridRow: pos.gridRow }}
                    className={`relative ${
                      isMonopoly ? "bg-[#e3f1e5]" : "bg-[#f8fafc]"
                    } text-slate-900 ${
                      isMonopoly ? "rounded-[2px]" : "rounded-[4px]"
                    } flex flex-col justify-between overflow-hidden text-center transition ${
                      isSelected
                        ? "ring-2 ring-sky-400 z-10"
                        : isActiveStandingTile
                        ? "ring-2 ring-amber-400/80"
                        : "hover:brightness-95"
                    }`}
                  >
                    {tile.kind === "city" && tile.color && isMonopoly ? (
                      <div className="relative w-full h-full flex flex-col justify-between bg-[#e3f1e5]">
                        {/* Classic Monopoly Top Color Bar */}
                        <div
                          style={{ backgroundColor: BLOCK_HEX_UI[tile.color] }}
                          className="h-[26%] w-full flex items-center justify-center gap-[1px] px-0.5 shrink-0 border-b border-black/15"
                        >
                          {tile.level === 5 ? (
                            <span className="px-1 rounded-[1px] bg-red-600 text-white text-[5px] sm:text-[7px] font-black leading-none flex items-center">
                              H
                            </span>
                          ) : tile.level > 0 ? (
                            Array.from({ length: tile.level }).map((_, idx) => (
                              <span
                                key={idx}
                                className="w-1 h-1 sm:w-1.5 sm:h-1.5 rounded-[1px] bg-emerald-400 border border-black/30"
                              />
                            ))
                          ) : null}
                        </div>

                        <div className="flex-1 flex flex-col items-center justify-between px-[1px] py-[1px] sm:py-0.5">
                          <span className="text-[4.8px] sm:text-[6.8px] font-bold uppercase tracking-tighter text-slate-900 leading-[1.05] line-clamp-2">
                            {tile.name}
                          </span>
                          {tile.mortgaged ? (
                            <span className="text-[4.8px] sm:text-[6.5px] font-black text-rose-600 uppercase leading-none">
                              MORT
                            </span>
                          ) : tile.ownerId ? (
                            <span
                              style={{ backgroundColor: tile.ownerColor ?? "#1e293b" }}
                              className="px-1 rounded-[2px] text-[5.5px] sm:text-[7.5px] font-extrabold font-mono-tabular text-white leading-tight"
                            >
                              ${tile.currentRent}
                            </span>
                          ) : (
                            <span className="text-[5.5px] sm:text-[7.5px] font-bold font-mono-tabular text-slate-700 leading-none">
                              ${tile.price}
                            </span>
                          )}
                        </div>
                      </div>
                    ) : tile.kind === "city" && tile.color ? (
                      <div
                        style={{ backgroundColor: BLOCK_HEX_UI[tile.color] }}
                        className="relative w-full h-full flex flex-col items-center justify-between px-0.5 py-1 text-white"
                      >
                        <div className="w-full flex items-center justify-center">
                          {tile.ownerId ? (
                            <span
                              style={{ backgroundColor: tile.ownerColor ?? "#1e293b" }}
                              className="px-1 py-[1px] rounded text-[7.5px] sm:text-[9px] font-extrabold font-mono-tabular text-white shadow-sm leading-none"
                            >
                              ${tile.currentRent}
                            </span>
                          ) : (
                            <span className="text-[8px] sm:text-[10px] font-bold font-mono-tabular text-white/95 leading-none">
                              ${tile.price}
                            </span>
                          )}
                        </div>
                        <span className="text-[6.8px] sm:text-[8.8px] font-extrabold uppercase tracking-tight leading-tight line-clamp-2 drop-shadow-[0_1px_1px_rgba(0,0,0,0.28)]">
                          {tile.name}
                        </span>
                        {tile.level > 0 ? (
                          <div className="flex items-center justify-center gap-[1.5px]">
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
                        ) : (
                          <span className="h-[3px]" />
                        )}
                      </div>
                    ) : tile.kind === "public" ? (
                      <div className="relative w-full h-full flex flex-col items-center justify-between px-[1px] py-[2px] sm:py-1">
                        <span
                          className={`${
                            isMonopoly
                              ? "text-[4.6px] sm:text-[6.5px]"
                              : "text-[5.5px] sm:text-[7.5px]"
                          } font-extrabold uppercase tracking-tighter text-slate-800 leading-[1.05] line-clamp-2`}
                        >
                          {tile.name}
                        </span>
                        <PublicTileIcon tile={tile} isMonopoly={isMonopoly} />
                        {tile.mortgaged ? (
                          <span className="text-[4.8px] sm:text-[6.5px] font-black text-rose-600 uppercase leading-none">
                            MORT
                          </span>
                        ) : tile.ownerId ? (
                          <span
                            style={{ backgroundColor: tile.ownerColor ?? "#1e293b" }}
                            className="px-1 py-[1px] rounded text-[5.5px] sm:text-[7.8px] font-extrabold font-mono-tabular text-white leading-none"
                          >
                            {tile.publicKind === "utility" ? "UTIL" : `$${tile.currentRent}`}
                          </span>
                        ) : (
                          <span className="text-[5.5px] sm:text-[7.8px] font-bold font-mono-tabular text-slate-600 leading-none">
                            ${tile.price}
                          </span>
                        )}
                      </div>
                    ) : tile.kind === "start" ? (
                      <div
                        className={`flex-1 flex flex-col items-center justify-center p-0.5 ${
                          isMonopoly ? "bg-[#d6ebd9]" : "bg-slate-100"
                        }`}
                      >
                        <span className="text-[5.5px] sm:text-[8px] font-black text-emerald-700">
                          +$200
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
                            : isMonopoly
                            ? "CHANCE"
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
                {/* Pass Start floating celebration banner */}
                <AnimatePresence>
                  {passingStartBanner && (
                    <motion.div
                      initial={{ opacity: 0, y: -12 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -12 }}
                      className="absolute top-2 inset-x-0 flex justify-center z-20 pointer-events-none"
                    >
                      <span className="px-3 py-1 rounded-full bg-emerald-600 text-white text-xs font-extrabold shadow-md">
                        {passingStartBanner}
                      </span>
                    </motion.div>
                  )}
                </AnimatePresence>

                {showActionModalInCenter ? (
                  game.phase === "CARD_POPUP" && game.pendingCard ? (
                    <motion.div
                      key={game.pendingCard.cardId}
                      initial={{ scale: 0.9, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      transition={{ duration: 0.22 }}
                      data-testid="business-card-popup"
                      className="w-full max-w-[270px] rounded-xl bg-white border border-slate-300 shadow-xl overflow-hidden text-center"
                    >
                      <div
                        className={`px-3 py-2 text-xs sm:text-sm font-extrabold uppercase tracking-wide text-white ${
                          game.pendingCard.deck === "Chance" ? "bg-amber-600" : "bg-sky-600"
                        }`}
                      >
                        {game.pendingCard.deck}
                      </div>
                      <div className="p-3 sm:p-4 space-y-3">
                        <p className="text-xs sm:text-sm font-semibold text-slate-800">
                          {game.pendingCard.text}
                        </p>
                        {isMyTurn ? (
                          <button
                            type="button"
                            data-testid="business-ack-card-btn"
                            onClick={() => dispatch("ACK_CARD")}
                            className="w-full min-h-[38px] rounded-lg bg-[#1d9bf0] hover:bg-sky-600 text-white text-xs font-bold"
                          >
                            OK
                          </button>
                        ) : (
                          <p className="text-[11px] text-slate-500">
                            Waiting for {activePlayer.nickname}…
                          </p>
                        )}
                      </div>
                    </motion.div>
                  ) : game.phase === "AUCTION_SELECT" && game.auction ? (
                    <div
                      data-testid="business-auction-panel"
                      className="w-full h-full rounded-xl bg-white border border-slate-300 shadow-lg flex flex-col overflow-hidden"
                    >
                      <div className="px-3 py-2 bg-amber-600 text-white text-xs font-bold uppercase flex items-center justify-between">
                        <span>Auction Trade</span>
                        <Gavel className="w-4 h-4" />
                      </div>
                      <div className="flex-1 overflow-y-auto p-3 space-y-2 text-xs">
                        {isMyTurn ? (
                          <>
                            <p className="font-semibold text-slate-700">
                              Choose one property to offer (+$100 trade bonus each):
                            </p>
                            <div className="grid grid-cols-1 gap-1.5">
                              {game.selfTradableTiles.map((idx) => {
                                const t = game.tiles[idx]!;
                                return (
                                  <button
                                    key={idx}
                                    type="button"
                                    onClick={() => dispatch("AUCTION_OFFER", { tileIndex: idx })}
                                    className="px-2.5 py-2 rounded-lg border border-slate-300 hover:bg-amber-50 text-left font-semibold flex items-center justify-between"
                                  >
                                    <span>{t.name}</span>
                                    <span className="font-mono-tabular text-slate-500">
                                      ${t.price}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                            <button
                              type="button"
                              onClick={() => dispatch("AUCTION_CANCEL")}
                              className="w-full min-h-[34px] rounded-lg border border-slate-300 bg-slate-100 font-semibold"
                            >
                              Cancel Auction
                            </button>
                          </>
                        ) : (
                          <p className="text-slate-600 text-center py-6">
                            {activePlayer.nickname} is selecting a property to auction…
                          </p>
                        )}
                      </div>
                    </div>
                  ) : game.phase === "AUCTION_BID" && game.auction ? (
                    <div
                      data-testid="business-auction-bid-panel"
                      className="w-full h-full rounded-xl bg-white border border-slate-300 shadow-lg flex flex-col overflow-hidden"
                    >
                      <div className="px-3 py-2 bg-amber-600 text-white text-xs font-bold uppercase flex items-center justify-between">
                        <span>
                          Offered: {game.tiles[game.auction.offeredTileIndex ?? 0]?.name} ($
                          {game.tiles[game.auction.offeredTileIndex ?? 0]?.price})
                        </span>
                        <span className="font-mono-tabular">{secondsLeft}s</span>
                      </div>
                      <div className="flex-1 overflow-y-auto p-2.5 space-y-2 text-xs">
                        {isMyTurn ? (
                          <>
                            <p className="font-semibold text-slate-700">Incoming Trade Offers:</p>
                            {game.auction.proposals.length === 0 ? (
                              <p className="text-slate-500 py-2">Waiting for players to propose…</p>
                            ) : (
                              game.auction.proposals.map((prop) => {
                                const bidder = game.players.find(
                                  (p) => p.playerId === prop.bidderId
                                );
                                const t = game.tiles[prop.tileIndex]!;
                                return (
                                  <button
                                    key={prop.bidderId}
                                    type="button"
                                    onClick={() =>
                                      dispatch("AUCTION_ACCEPT", { bidderId: prop.bidderId })
                                    }
                                    className="w-full px-2.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold flex items-center justify-between"
                                  >
                                    <span>
                                      {bidder?.nickname}: {t.name} (${t.price})
                                    </span>
                                    <span>Accept</span>
                                  </button>
                                );
                              })
                            )}
                            <button
                              type="button"
                              onClick={() => dispatch("AUCTION_CANCEL")}
                              className="w-full min-h-[34px] rounded-lg border border-slate-300 bg-slate-100 font-semibold text-slate-800"
                            >
                              Cancel Trade
                            </button>
                          </>
                        ) : !isSpectator && game.selfTradableTiles.length > 0 ? (
                          <div className="space-y-2">
                            <p className="font-semibold text-slate-700">
                              Propose one of your properties to swap (+$100 bonus):
                            </p>
                            <div className="grid grid-cols-1 gap-1">
                              {game.selfTradableTiles.map((idx) => {
                                const t = game.tiles[idx]!;
                                const chosen = selectedBidTile === idx;
                                return (
                                  <button
                                    key={idx}
                                    type="button"
                                    onClick={() => {
                                      setSelectedBidTile(idx);
                                      void dispatch("AUCTION_BID", { tileIndex: idx });
                                    }}
                                    className={`px-2.5 py-1.5 rounded-lg border text-left font-semibold flex items-center justify-between ${
                                      chosen
                                        ? "border-amber-600 bg-amber-50"
                                        : "border-slate-300 hover:bg-slate-50"
                                    }`}
                                  >
                                    <span>{t.name}</span>
                                    <span className="font-mono-tabular">${t.price}</span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        ) : (
                          <p className="text-slate-500 text-center py-6">
                            You have no tradable unbuilt properties for this auction.
                          </p>
                        )}
                      </div>
                    </div>
                  ) : game.phase === "CASH_AUCTION" && game.cashAuction ? (
                    (() => {
                      const auc = game.cashAuction;
                      const aucTile = game.tiles[auc.tileIndex]!;
                      const hasPassed = auc.passedIds.includes(room.selfId);
                      const isHighBidder = auc.highestBidderId === room.selfId;
                      const highBidder = game.players.find((p) => p.playerId === auc.highestBidderId);
                      const minBid = Math.max(10, auc.highestBid + 10);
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
                            <span className="font-mono-tabular shrink-0 ml-2">{secondsLeft}s</span>
                          </div>
                          <div className="p-3 space-y-2.5">
                            <div className="text-[11px] text-slate-500">
                              Bank Auction (List ${aucTile.price})
                            </div>
                            <div className="py-1.5 px-2 rounded-lg bg-slate-100 font-mono-tabular">
                              <div className="text-xs text-slate-500">Highest Bid</div>
                              <div className="text-lg font-black text-emerald-700">
                                {auc.highestBid > 0 ? `$${auc.highestBid}` : "No Bids Yet"}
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
                                    {[minBid, minBid + 20, minBid + 50].map((amt) => (
                                      <button
                                        key={amt}
                                        type="button"
                                        disabled={myCash < amt}
                                        onClick={() => dispatch("CASH_BID", { amount: amt })}
                                        className="min-h-[34px] rounded-md bg-[#1d9bf0] hover:bg-sky-600 disabled:opacity-40 text-white text-xs font-extrabold font-mono-tabular"
                                      >
                                        ${amt}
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
                    {isMonopoly ? <CenterMonopolyArt /> : <CenterCityHallSvg />}
                    {(isRollingDice || game.lastRoll) && (
                      <div className="relative z-10 mt-auto mb-3 sm:mb-5">
                        <AnimatedDice
                          value={game.lastRoll?.value ?? 2}
                          dice={game.lastRoll?.dice}
                          isDoubles={game.lastRoll?.isDoubles}
                          twoDice={isMonopoly}
                          rolling={isRollingDice}
                          rollerName={lastRoller?.nickname}
                          compact={isMonopoly}
                        />
                      </div>
                    )}
                    {!isRollingDice && !game.lastRoll && (
                      <p className="relative z-10 mt-auto mb-2 text-[11px] font-semibold text-slate-700 bg-white/70 px-2.5 py-0.5 rounded-full">
                        Tap any property to inspect rent or build
                      </p>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Smooth Animated Floating Player Token Dots Layer */}
            <div className="pointer-events-none absolute inset-[2px] z-10">
              {game.players.map((p) => {
                if (p.bankrupt) return null;
                const posIdx = animatedPos[p.playerId] ?? p.position;
                const gridPos = gridPositionForTile(posIdx, boardSize);
                const group = tileTokenGroups.get(posIdx) ?? [p];
                const slotInGroup = Math.max(
                  0,
                  group.findIndex((g) => g.playerId === p.playerId)
                );
                const [ox, oy] =
                  group.length > 1 ? TOKEN_OFFSETS[slotInGroup % 4]! : [0, 0];

                const leftPct = ((gridPos.gridColumn - 0.5) / gridDim) * 100 + ox;
                const topPct = ((gridPos.gridRow - 0.5) / gridDim) * 100 + oy;
                const isHopping = hoppingPlayerId === p.playerId;

                return (
                  <motion.div
                    key={p.playerId}
                    data-testid={`business-token-${p.playerId}`}
                    initial={false}
                    animate={{
                      left: `${leftPct}%`,
                      top: `${topPct}%`,
                      scale: isHopping ? 1.25 : 1,
                    }}
                    transition={{
                      type: "spring",
                      stiffness: 420,
                      damping: 26,
                      mass: 0.6,
                    }}
                    className="absolute"
                  >
                    <div className="relative -translate-x-1/2 -translate-y-1/2">
                      {/* Active turn pulsing halo */}
                      {p.isTurn && (
                        <motion.span
                          animate={{ scale: [1, 1.55, 1], opacity: [0.75, 0.1, 0.75] }}
                          transition={{ duration: 1.4, repeat: Infinity, ease: "easeInOut" }}
                          style={{ backgroundColor: p.tokenColor }}
                          className="absolute inset-0 rounded-full"
                        />
                      )}
                      {/* Glossy 3D Player Token Disc */}
                      <span
                        style={{
                          backgroundColor: p.tokenColor,
                          boxShadow: "0 3px 8px rgba(0,0,0,0.45)",
                        }}
                        className="relative flex items-center justify-center w-3.5 h-3.5 sm:w-4.5 sm:h-4.5 rounded-full border-2 border-white"
                      >
                        <span className="w-1.5 h-1.5 rounded-full bg-white/85" />
                      </span>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          </div>

          {errorMsg && (
            <div className="rounded-lg bg-rose-500/20 border border-rose-400/50 px-3 py-1.5 text-xs text-rose-200 text-center">
              {errorMsg}
            </div>
          )}

          {/* Bottom Area: Screenshot-matched Player Panels + Big Blue Action Button */}
          <div className="pt-1 flex items-center justify-between gap-2 sm:gap-4">
            <div className="flex flex-col gap-3 min-w-0">
              {leftPlayers.map((p) => renderPlayerSlot(p, false))}
            </div>

            {/* Center Primary Blue Action Cluster */}
            <div className="flex flex-col items-center gap-1.5 shrink-0">
              {isMyTurn && game.phase === "ROLL" && !isAnimatingMove && (
                <button
                  type="button"
                  data-testid="business-roll-btn"
                  onClick={() => dispatch("ROLL")}
                  className={`min-w-[122px] sm:min-w-[144px] min-h-[52px] px-5 py-3 rounded-xl active:scale-95 font-extrabold tracking-wide shadow-lg transition ${
                    game.bonusRollPending
                      ? "bg-amber-400 hover:bg-amber-300 text-slate-950 text-sm sm:text-base"
                      : "bg-[#1d9bf0] hover:bg-sky-500 text-white text-base"
                  }`}
                >
                  {game.bonusRollPending
                    ? isMonopoly
                      ? "DOUBLES · ROLL AGAIN"
                      : "ROLL 6 AGAIN"
                    : "ROLL"}
                </button>
              )}

              {isMyTurn && game.phase === "JAIL_DECISION" && !isAnimatingMove && (
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={(myPlayer?.cash ?? 0) < (game.jailBailCost ?? 50)}
                      onClick={() => dispatch("PAY_JAIL")}
                      className="min-h-[42px] px-3 py-2 rounded-xl bg-[#1d9bf0] hover:bg-sky-500 disabled:opacity-45 text-white text-xs font-bold"
                    >
                      Pay ${game.jailBailCost ?? 50}
                    </button>
                    {(myPlayer?.jailCardsCount ?? 0) > 0 && (
                      <button
                        type="button"
                        onClick={() => dispatch("USE_JAIL_CARD")}
                        className="min-h-[42px] px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold"
                      >
                        Use Card
                      </button>
                    )}
                  </div>
                  {isMonopoly ? (
                    <button
                      type="button"
                      onClick={() => dispatch("ROLL")}
                      className="min-h-[34px] px-3 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-extrabold"
                    >
                      Roll for Doubles
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => dispatch("WAIT_JAIL")}
                      className="min-h-[34px] px-3 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-semibold"
                    >
                      Skip Turn in Jail
                    </button>
                  )}
                </div>
              )}

              {isMyTurn && game.phase === "NEGATIVE_CASH" && !isAnimatingMove && (
                <div className="px-3 py-2 rounded-xl bg-rose-600/90 text-white text-xs font-bold text-center max-w-[155px]">
                  Negative cash! Tap owned tiles to sell buildings or mortgage.
                </div>
              )}

              {(isAnimatingMove ||
                !isMyTurn ||
                (game.phase !== "ROLL" &&
                  game.phase !== "POST_ACTION" &&
                  game.phase !== "JAIL_DECISION" &&
                  game.phase !== "NEGATIVE_CASH")) && (
                <div className="min-w-[122px] min-h-[48px] px-4 py-2 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center text-xs font-bold text-slate-200 text-center">
                  {isAnimatingMove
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
              {rightPlayers.map((p) => renderPlayerSlot(p, true))}
            </div>
          </div>

          {/* Mobile expandable transaction feed */}
          {feedOpen && (
            <div className="lg:hidden rounded-xl bg-[#1f2228] border border-white/10 p-3 space-y-2">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-300">
                Transaction Feed
              </div>
              <div className="max-h-40 overflow-y-auto space-y-1 text-xs text-slate-300">
                {game.feed.map((f) => (
                  <div key={f.id} className="border-b border-white/5 pb-1">
                    {f.text}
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
                {myPlayer ? `$${myPlayer.cash.toLocaleString()}` : "Spectator"}
              </span>
            </div>
            <div className="space-y-1.5 max-h-52 overflow-y-auto">
              {game.tiles.filter((t) => t.ownerId === room.selfId).length === 0 ? (
                <p className="text-xs text-slate-400">
                  No properties owned yet. Land on cities or public hubs to buy!
                </p>
              ) : (
                game.tiles
                  .filter((t) => t.ownerId === room.selfId)
                  .map((t) => (
                    <button
                      key={t.index}
                      type="button"
                      onClick={() => setSelectedTileIdx(t.index)}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 flex items-center justify-between text-xs text-left"
                    >
                      <span className="flex items-center gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-sm"
                          style={{
                            backgroundColor: t.color ? BLOCK_HEX_UI[t.color] : "#64748b",
                          }}
                        />
                        <span className="font-semibold">{t.name}</span>
                      </span>
                      <span className="font-mono-tabular text-slate-300">
                        {t.level === 5
                          ? "Hotel"
                          : t.level > 0
                          ? `${t.level}H`
                          : `Rent $${t.currentRent}`}
                      </span>
                    </button>
                  ))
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
                  {f.text}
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
