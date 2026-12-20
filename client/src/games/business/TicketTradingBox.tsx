import { useEffect, useState, type DragEvent } from "react";
import { motion } from "framer-motion";
import { ArrowLeftRight, Check, Gavel, Sparkles, X } from "lucide-react";
import { BLOCK_HEX_UI, type BusinessTilePublic } from "./TileCardPanel";

export interface AuctionBidPublic {
  bidderId: string;
  tileIndex: number;
  submittedAt?: number;
}

export interface AuctionStatePublic {
  initiatorId: string;
  tradeBoxOpen?: boolean;
  offeredTileIndex: number | null;
  proposals: AuctionBidPublic[];
  passedBidderIds?: string[];
  offerDeadlineAt: number | null;
  selectedBidderId?: string | null;
  origin?: "tile" | "turn";
}

interface PlayerLite {
  playerId: string;
  nickname: string;
  tokenColor: string;
  bankrupt?: boolean;
}

interface TicketTradingBoxProps {
  phase: "AUCTION_SELECT" | "AUCTION_BID" | "AUCTION_REVIEW";
  currency?: string;
  auction: AuctionStatePublic;
  tiles: BusinessTilePublic[];
  players: PlayerLite[];
  selfId: string;
  isSpectator: boolean;
  selfTradableTiles: number[];
  phaseDeadlineAt: number;
  getServerNow: () => number;
  onOpenBox: () => void;
  onOfferTile: (tileIndex: number) => void;
  onRemoveOffer: () => void;
  onSubmitBid: (tileIndex: number) => void;
  onWithdrawBid: () => void;
  onPassBid: () => void;
  onSelectTarget: (bidderId: string | null) => void;
  onConfirmTrade: (bidderId: string) => void;
  onCancel: () => void;
}

function TokenDiscBadge({ color }: { color: string }) {
  return (
    <span
      style={{
        backgroundColor: color,
        boxShadow: "0 2px 6px rgba(0,0,0,0.38)",
      }}
      className="w-6 h-6 sm:w-7 sm:h-7 rounded-full border-[2.5px] border-white flex items-center justify-center shrink-0"
    >
      <span className="w-2 h-2 rounded-full bg-white/85" />
    </span>
  );
}

function MiniTicketSquare({
  tile,
  small,
}: {
  tile: BusinessTilePublic;
  small?: boolean;
}) {
  const colorHex = tile.color ? BLOCK_HEX_UI[tile.color] ?? "#475569" : "#334155";
  const displayVal = tile.currentRent > 0 ? tile.currentRent : tile.price;

  return (
    <div
      style={{ backgroundColor: colorHex }}
      className={`w-full h-full flex flex-col items-center justify-between text-white rounded-md border border-white/80 overflow-hidden ${
        small ? "p-1" : "p-1.5"
      }`}
    >
      <span className="px-1.5 py-[1px] rounded bg-black/25 border border-white/50 text-[8px] sm:text-[10px] font-extrabold font-mono-tabular leading-tight">
        ${displayVal}
      </span>
      <span
        className={`${
          small ? "text-[6.5px] sm:text-[8px]" : "text-[8px] sm:text-[10px]"
        } font-extrabold uppercase tracking-tight text-center leading-tight line-clamp-2 drop-shadow-[0_1px_1px_rgba(0,0,0,0.3)]`}
      >
        {tile.name}
      </span>
    </div>
  );
}

export function TicketTradingBox({
  phase,
  currency = "$",
  auction,
  tiles,
  players,
  selfId,
  isSpectator,
  selfTradableTiles,
  phaseDeadlineAt,
  getServerNow,
  onOpenBox,
  onOfferTile,
  onRemoveOffer,
  onSubmitBid,
  onWithdrawBid,
  onPassBid,
  onSelectTarget,
  onConfirmTrade,
  onCancel,
}: TicketTradingBoxProps) {
  const [dragOverZone, setDragOverZone] = useState<"offer" | "bid" | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(() =>
    Math.max(0, Math.ceil((phaseDeadlineAt - getServerNow()) / 1000))
  );

  useEffect(() => {
    const update = () => {
      setSecondsLeft(Math.max(0, Math.ceil((phaseDeadlineAt - getServerNow()) / 1000)));
    };
    update();
    if (phase !== "AUCTION_BID") return;
    const id = window.setInterval(update, 250);
    return () => window.clearInterval(id);
  }, [phase, phaseDeadlineAt, getServerNow]);

  const isInitiator = auction.initiatorId === selfId;
  const initiator = players.find((p) => p.playerId === auction.initiatorId);
  const opponents = players.filter(
    (p) => !p.bankrupt && p.playerId !== auction.initiatorId
  );
  const offeredTile =
    auction.offeredTileIndex !== null ? tiles[auction.offeredTileIndex] ?? null : null;
  const myBid = auction.proposals.find((p) => p.bidderId === selfId) ?? null;
  const iPassed = Boolean(auction.passedBidderIds?.includes(selfId));

  // Entry prompt on Bankroll Auction tile before opening the Ticket Trading Box
  if (phase === "AUCTION_SELECT" && !auction.tradeBoxOpen) {
    return (
      <div
        data-testid="business-auction-launcher"
        onDragOver={(e) => {
          if (isInitiator) {
            e.preventDefault();
            setDragOverZone("offer");
          }
        }}
        onDragLeave={() => setDragOverZone(null)}
        onDrop={(e) => {
          if (!isInitiator) return;
          e.preventDefault();
          setDragOverZone(null);
          const tileIndex = Number(e.dataTransfer.getData("text/plain"));
          if (Number.isInteger(tileIndex)) onOfferTile(tileIndex);
        }}
        className={`w-[92%] max-w-[290px] rounded-xl bg-white/95 backdrop-blur-sm border-2 shadow-xl overflow-hidden text-center z-20 transition ${
          dragOverZone === "offer" ? "border-amber-400 ring-2 ring-amber-400/60" : "border-slate-300"
        }`}
      >
        <div className="px-3 py-2 bg-amber-600 text-white text-xs font-extrabold uppercase flex items-center justify-between">
          <span>Auction Trade (+{currency}100 Bonus)</span>
          <Gavel className="w-4 h-4" />
        </div>
        <div className="p-3.5 space-y-2.5 text-xs text-slate-700">
          {isInitiator ? (
            <>
              <p className="font-semibold">
                Swap an unbuilt property with an opponent via the interactive Ticket Trading Box.
              </p>
              <button
                type="button"
                data-testid="open-trade-box-btn"
                onClick={onOpenBox}
                className="w-full min-h-[38px] px-3 rounded-lg bg-[#1d9bf0] hover:bg-sky-600 text-white font-extrabold flex items-center justify-center gap-1.5 shadow"
              >
                <ArrowLeftRight className="w-4 h-4" />
                Offer Ticket for Trade
              </button>
              <button
                type="button"
                onClick={onCancel}
                className="w-full min-h-[32px] rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold"
              >
                Skip Auction
              </button>
            </>
          ) : (
            <p className="py-3 text-slate-500 font-medium">
              {initiator?.nickname ?? "Player"} landed on Auction…
            </p>
          )}
        </div>
      </div>
    );
  }

  function handleDrop(zone: "offer" | "bid", e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragOverZone(null);
    const raw = e.dataTransfer.getData("text/plain");
    const tileIndex = Number(raw);
    if (!Number.isInteger(tileIndex)) return;
    if (zone === "offer" && isInitiator && phase === "AUCTION_SELECT") {
      onOfferTile(tileIndex);
    } else if (zone === "bid" && !isInitiator && phase === "AUCTION_BID") {
      onSubmitBid(tileIndex);
    }
  }

  const showOpponentGlow =
    phase === "AUCTION_BID" && !isInitiator && !isSpectator && selfTradableTiles.length > 0;

  return (
    <div
      data-testid="ticket-trading-box"
      onDragOver={(e) => {
        if ((isInitiator && phase === "AUCTION_SELECT") || (!isInitiator && phase === "AUCTION_BID")) {
          e.preventDefault();
          setDragOverZone(isInitiator ? "offer" : "bid");
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setDragOverZone(null);
        }
      }}
      onDrop={(e) => handleDrop(isInitiator ? "offer" : "bid", e)}
      className={`w-[96%] max-w-[335px] max-h-[96%] rounded-xl bg-[#cbd7df]/95 backdrop-blur-sm text-slate-900 border-2 shadow-2xl flex flex-col overflow-hidden z-20 transition ${
        dragOverZone ? "border-amber-400 ring-2 ring-amber-400/60" : "border-slate-500/40"
      }`}
    >
      {/* Top Notification / Phase Strip */}
      {phase === "AUCTION_BID" && !isInitiator && (
        <div
          data-testid="trade-notification-banner"
          className="px-2 py-1 bg-amber-300 text-amber-950 text-[10px] font-extrabold text-center border-b border-amber-400 shrink-0"
        >
          A player has offered a ticket! You can trade too.
        </div>
      )}
      {phase === "AUCTION_REVIEW" && (
        <div
          data-testid="trade-closed-banner"
          className="px-2 py-1 bg-emerald-500 text-white text-[10px] font-extrabold text-center border-b border-emerald-600 shrink-0"
        >
          {isInitiator
            ? auction.proposals.length > 0
              ? "Trading closed! Tap an offer slot below & Confirm Trade."
              : "Trading closed — no offers received. Retrieve your ticket."
            : `Trading closed! ${initiator?.nickname ?? "Initiator"} is confirming…`}
        </div>
      )}

      {/* Bankroll Screenshot-Matched Trading Canvas */}
      <div className="flex-1 min-h-0 overflow-y-auto px-2.5 py-2 flex flex-col items-center justify-between gap-2">
        {/* 1. Top Initiator Token + Offered Ticket Card */}
        <div className="relative flex items-center justify-center pt-0.5 shrink-0">
          <div className="relative flex items-center">
            <div className="-mr-3 z-10">
              <TokenDiscBadge color={initiator?.tokenColor ?? "#22c55e"} />
            </div>
            {offeredTile ? (
              <motion.div
                initial={{ scale: 0.85, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                className="relative w-16 h-16 sm:w-20 sm:h-20 rounded-lg shadow-md"
              >
                <MiniTicketSquare tile={offeredTile} />
                {isInitiator && phase !== "AUCTION_SELECT" && (
                  <button
                    type="button"
                    data-testid="retrieve-offered-btn"
                    onClick={onRemoveOffer}
                    title="Retrieve ticket"
                    className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-rose-600 hover:bg-rose-700 text-white flex items-center justify-center shadow"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </motion.div>
            ) : (
              <div
                data-testid="offer-dropzone"
                onDragOver={(e) => {
                  if (isInitiator && phase === "AUCTION_SELECT") {
                    e.preventDefault();
                    setDragOverZone("offer");
                  }
                }}
                onDragLeave={() => setDragOverZone(null)}
                onDrop={(e) => handleDrop("offer", e)}
                className={`w-24 h-16 sm:w-28 sm:h-20 rounded-lg border-2 border-dashed flex items-center justify-center p-1.5 text-center text-[9.5px] font-bold transition ${
                  dragOverZone === "offer"
                    ? "border-amber-500 bg-amber-100 text-amber-950"
                    : "border-slate-400 bg-white/85 text-slate-600"
                }`}
              >
                {isInitiator
                  ? "Drag from board or tap below"
                  : `Waiting for ${initiator?.nickname ?? "player"}…`}
              </div>
            )}
          </div>
        </div>

        {/* 2. Center Heading */}
        <div className="text-center leading-tight shrink-0">
          <div className="text-xs sm:text-sm font-bold text-slate-800">
            {phase === "AUCTION_SELECT"
              ? "Offer a ticket for trade"
              : phase === "AUCTION_REVIEW"
              ? auction.proposals.length > 0
                ? "Select opponent ticket to swap"
                : "No trades offered"
              : isInitiator && auction.proposals.length > 0
              ? "Tap any opponent ticket to accept now"
              : "Choose your property to trade"}
          </div>
        </div>

        {/* 3. Opponent Disc Slots Row (matching Bankroll's 1-slot-per-opponent with X PASS / ticket cards) */}
        {phase !== "AUCTION_SELECT" && (
          <div className="flex items-center justify-center gap-3 sm:gap-4 flex-wrap py-0.5 shrink-0">
            {opponents.map((op) => {
              const proposal = auction.proposals.find((p) => p.bidderId === op.playerId);
              const passed = Boolean(auction.passedBidderIds?.includes(op.playerId));
              const bidTile = proposal ? tiles[proposal.tileIndex] : null;
              const isSelfSlot = op.playerId === selfId;
              const isSelected = auction.selectedBidderId === op.playerId;

              return (
                <div
                  key={op.playerId}
                  className="relative flex items-center"
                >
                  <div className="-mr-2.5 z-10">
                    <TokenDiscBadge color={op.tokenColor} />
                  </div>

                  <div
                    data-testid={bidTile ? `trade-proposal-${op.playerId}` : `trade-slot-${op.playerId}`}
                    onDragOver={(e) => {
                      if (isSelfSlot && phase === "AUCTION_BID") {
                        e.preventDefault();
                        setDragOverZone("bid");
                      }
                    }}
                    onDragLeave={() => setDragOverZone(null)}
                    onDrop={(e) => {
                      if (isSelfSlot && phase === "AUCTION_BID") {
                        handleDrop("bid", e);
                      }
                    }}
                    onClick={() => {
                      if (
                        isInitiator &&
                        (phase === "AUCTION_BID" || phase === "AUCTION_REVIEW") &&
                        bidTile
                      ) {
                        onSelectTarget(isSelected ? null : op.playerId);
                      }
                    }}
                    className={`relative w-14 h-16 sm:w-16 sm:h-[72px] rounded-lg flex flex-col items-center justify-center transition ${
                      isSelected
                        ? "ring-2 ring-emerald-500 shadow-[0_0_12px_rgba(16,185,129,0.75)] bg-white"
                        : isSelfSlot && phase === "AUCTION_BID" && dragOverZone === "bid"
                        ? "ring-2 ring-amber-400 bg-amber-50"
                        : isSelfSlot && phase === "AUCTION_BID" && !bidTile && !passed
                        ? "border-2 border-dashed border-amber-500 bg-white/95"
                        : "bg-white/95 border border-slate-300/80 shadow-sm"
                    } ${
                      isInitiator &&
                      (phase === "AUCTION_BID" || phase === "AUCTION_REVIEW") &&
                      bidTile
                        ? "cursor-pointer hover:scale-105"
                        : ""
                    }`}
                  >
                    {bidTile ? (
                      <>
                        <MiniTicketSquare tile={bidTile} small />
                        {isSelected && (
                          <span className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-emerald-600 text-white flex items-center justify-center shadow">
                            <Check className="w-2.5 h-2.5" />
                          </span>
                        )}
                        {isSelfSlot && phase === "AUCTION_BID" && (
                          <button
                            type="button"
                            data-testid="withdraw-bid-btn"
                            title="Remove from box"
                            onClick={(e) => {
                              e.stopPropagation();
                              onWithdrawBid();
                            }}
                            className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-rose-600 hover:bg-rose-700 text-white flex items-center justify-center shadow"
                          >
                            <X className="w-2.5 h-2.5" />
                          </button>
                        )}
                      </>
                    ) : passed ? (
                      <div className="flex flex-col items-center justify-center text-slate-400 select-none">
                        <X className="w-7 h-7 stroke-[2.6]" />
                        <span className="text-[8px] font-black tracking-wider leading-none">
                          PASS
                        </span>
                      </div>
                    ) : (
                      <span className="text-[8px] font-semibold text-slate-400 text-center px-1">
                        {isSelfSlot && phase === "AUCTION_BID" ? "Drop / Tap" : ""}
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* 4. Interactive Eligible Inventory Chips (for Initiator setup OR Opponents during Auction) */}
        {((phase === "AUCTION_SELECT" && isInitiator) ||
          (phase === "AUCTION_BID" && !isInitiator && !isSpectator)) &&
          selfTradableTiles.length > 0 && (
            <div className="w-full space-y-1 shrink-0">
              <div className="flex items-center justify-between text-[9px] font-extrabold uppercase tracking-wider text-slate-600 px-0.5">
                <span>
                  {isInitiator ? "Your Eligible Tickets" : "Tap / Drag Eligible Ticket"}
                </span>
                {showOpponentGlow && (
                  <span className="inline-flex items-center gap-0.5 text-amber-700">
                    <Sparkles className="w-2.5 h-2.5" /> Glowing
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                {selfTradableTiles.map((idx) => {
                  const t = tiles[idx];
                  if (!t) return null;
                  const alreadyInBox = myBid?.tileIndex === idx;
                  const colorHex = t.color ? BLOCK_HEX_UI[t.color] ?? "#475569" : "#334155";
                  return (
                    <button
                      key={idx}
                      type="button"
                      draggable
                      data-testid={`trade-inv-tile-${idx}`}
                      onDragStart={(e) => {
                        e.dataTransfer.setData("text/plain", String(idx));
                      }}
                      onClick={() => {
                        if (phase === "AUCTION_SELECT" && isInitiator) {
                          onOfferTile(idx);
                        } else if (phase === "AUCTION_BID" && !isInitiator) {
                          onSubmitBid(idx);
                        }
                      }}
                      style={{ backgroundColor: colorHex }}
                      className={`shrink-0 rounded-md border px-2 py-1 text-left text-white transition flex items-center gap-1.5 ${
                        alreadyInBox
                          ? "border-white ring-2 ring-emerald-400 scale-[1.03]"
                          : showOpponentGlow
                          ? "border-amber-200 ring-2 ring-amber-400 shadow-[0_0_12px_rgba(251,191,36,0.9)] animate-pulse"
                          : "border-white/75 hover:brightness-110"
                      }`}
                    >
                      <span className="px-1 rounded bg-black/25 font-mono-tabular text-[9px] font-extrabold">
                        ${t.price}
                      </span>
                      <span className="font-extrabold text-[10px] whitespace-nowrap drop-shadow-[0_1px_1px_rgba(0,0,0,0.3)]">
                        {t.name}
                      </span>
                    </button>
                  );
                })}
                {!isInitiator && phase === "AUCTION_BID" && !iPassed && (
                  <button
                    type="button"
                    data-testid="pass-trade-btn"
                    onClick={onPassBid}
                    className="shrink-0 rounded-md bg-slate-500 hover:bg-slate-600 text-white px-2.5 py-1 text-[10px] font-extrabold uppercase"
                  >
                    Pass
                  </button>
                )}
              </div>
            </div>
          )}

        {/* 5. Footer Status / Confirmation Controls */}
        <div className="w-full pt-0.5 flex flex-col items-center gap-1.5 shrink-0">
          {phase === "AUCTION_BID" && (
            <div
              data-testid="trade-box-timer"
              className="text-xs sm:text-sm font-semibold text-slate-800"
            >
              Auction closing in{" "}
              <span className="font-extrabold font-mono-tabular">{secondsLeft} sec</span>
            </div>
          )}

          {isInitiator && (phase === "AUCTION_BID" || phase === "AUCTION_REVIEW") ? (
            <div className="w-full flex items-center gap-1.5">
              {auction.proposals.length > 0 ? (
                <button
                  type="button"
                  data-testid="confirm-trade-btn"
                  disabled={!auction.selectedBidderId}
                  onClick={() => {
                    if (auction.selectedBidderId) {
                      onConfirmTrade(auction.selectedBidderId);
                    }
                  }}
                  className="flex-1 min-h-[34px] rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-400 text-white text-xs font-extrabold flex items-center justify-center gap-1 shadow transition"
                >
                  <Check className="w-3.5 h-3.5" />
                  {auction.selectedBidderId ? "Confirm Trade" : "Select Ticket Above"}
                </button>
              ) : phase === "AUCTION_REVIEW" ? (
                <button
                  type="button"
                  data-testid="retrieve-empty-trade-btn"
                  onClick={onRemoveOffer}
                  className="flex-1 min-h-[34px] rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-xs font-extrabold shadow"
                >
                  Retrieve Ticket
                </button>
              ) : null}
              <button
                type="button"
                onClick={onCancel}
                className="min-h-[34px] px-3 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-bold"
              >
                Cancel
              </button>
            </div>
          ) : isInitiator && phase === "AUCTION_SELECT" ? (
            <button
              type="button"
              data-testid="cancel-trade-box-btn"
              onClick={onCancel}
              className="w-full min-h-[30px] rounded-lg bg-white/90 border border-slate-300 hover:bg-white text-slate-700 text-[11px] font-bold"
            >
              Close Box
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
