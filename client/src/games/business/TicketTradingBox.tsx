import { useState, type DragEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeftRight, Check, Clock, Gavel, Sparkles, Trash2, X } from "lucide-react";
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
  offerDeadlineAt: number | null;
  selectedBidderId?: string | null;
  origin?: "tile" | "turn";
}

interface PlayerLite {
  playerId: string;
  nickname: string;
  tokenColor: string;
}

interface TicketTradingBoxProps {
  phase: "AUCTION_SELECT" | "AUCTION_BID" | "AUCTION_REVIEW";
  auction: AuctionStatePublic;
  tiles: BusinessTilePublic[];
  players: PlayerLite[];
  selfId: string;
  isSpectator: boolean;
  selfTradableTiles: number[];
  secondsLeft: number;
  onOpenBox: () => void;
  onOfferTile: (tileIndex: number) => void;
  onRemoveOffer: () => void;
  onSubmitBid: (tileIndex: number) => void;
  onWithdrawBid: () => void;
  onSelectTarget: (bidderId: string | null) => void;
  onConfirmTrade: (bidderId: string) => void;
  onCancel: () => void;
}

function TicketChipCard({
  tile,
  ownerName,
  highlightColor,
  badge,
  actionBtn,
}: {
  tile: BusinessTilePublic;
  ownerName: string;
  highlightColor?: "amber" | "emerald" | "sky";
  badge?: string;
  actionBtn?: React.ReactNode;
}) {
  const colorHex = tile.color ? BLOCK_HEX_UI[tile.color] ?? "#475569" : "#334155";
  const ringCls =
    highlightColor === "emerald"
      ? "ring-2 ring-emerald-500 border-emerald-500 shadow-[0_0_16px_rgba(16,185,129,0.45)]"
      : highlightColor === "amber"
      ? "ring-2 ring-amber-400 border-amber-400 shadow-[0_0_12px_rgba(251,191,36,0.35)]"
      : "border-slate-300";

  return (
    <motion.div
      initial={{ scale: 0.92, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      exit={{ scale: 0.88, opacity: 0 }}
      transition={{ duration: 0.18 }}
      className={`rounded-lg bg-white border ${ringCls} overflow-hidden text-left shadow-sm shrink-0`}
    >
      <div
        style={{ backgroundColor: colorHex }}
        className="px-2 py-1 text-[10px] font-extrabold uppercase tracking-wide text-white flex items-center justify-between gap-1"
      >
        <span className="truncate">{tile.name}</span>
        <span className="font-mono-tabular shrink-0">${tile.price}</span>
      </div>
      <div className="px-2 py-1 flex items-center justify-between gap-1 text-[10px] text-slate-700">
        <span className="truncate font-semibold">Owner: {ownerName}</span>
        <div className="flex items-center gap-1 shrink-0">
          {badge && (
            <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold text-[9px]">
              {badge}
            </span>
          )}
          {actionBtn}
        </div>
      </div>
    </motion.div>
  );
}

export function TicketTradingBox({
  phase,
  auction,
  tiles,
  players,
  selfId,
  isSpectator,
  selfTradableTiles,
  secondsLeft,
  onOpenBox,
  onOfferTile,
  onRemoveOffer,
  onSubmitBid,
  onWithdrawBid,
  onSelectTarget,
  onConfirmTrade,
  onCancel,
}: TicketTradingBoxProps) {
  const [dragOverZone, setDragOverZone] = useState<"offer" | "bid" | null>(null);

  const isInitiator = auction.initiatorId === selfId;
  const initiator = players.find((p) => p.playerId === auction.initiatorId);
  const offeredTile =
    auction.offeredTileIndex !== null ? tiles[auction.offeredTileIndex] ?? null : null;
  const myBid = auction.proposals.find((p) => p.bidderId === selfId) ?? null;

  // Entry prompt on Bankroll Auction tile before clicking "Offer Ticket for Trade"
  if (phase === "AUCTION_SELECT" && !auction.tradeBoxOpen) {
    return (
      <div
        data-testid="business-auction-launcher"
        className="w-[92%] max-w-[290px] rounded-xl bg-white border border-slate-300 shadow-xl overflow-hidden text-center z-20"
      >
        <div className="px-3 py-2 bg-amber-600 text-white text-xs font-extrabold uppercase flex items-center justify-between">
          <span>Auction Trade (+$100 Bonus)</span>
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
      className="w-[95%] max-w-[330px] max-h-[96%] rounded-xl bg-[#f8fafc] text-slate-900 border-2 border-slate-700/70 shadow-2xl flex flex-col overflow-hidden z-20"
    >
      {/* Header + Synchronized Countdown */}
      <div className="px-2.5 py-2 bg-slate-900 text-white flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1.5 text-[11px] sm:text-xs font-extrabold uppercase tracking-wide">
          <ArrowLeftRight className="w-3.5 h-3.5 text-amber-400" />
          <span>Ticket Trading Box</span>
        </div>
        <div className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/15 font-mono-tabular text-[11px] font-bold">
          <Clock className="w-3 h-3 text-amber-300" />
          <span
            data-testid="trade-box-timer"
            className={phase === "AUCTION_BID" && secondsLeft <= 5 ? "text-amber-300" : ""}
          >
            {phase === "AUCTION_SELECT"
              ? "Setup"
              : phase === "AUCTION_REVIEW"
              ? "Closed"
              : `${secondsLeft}s`}
          </span>
        </div>
      </div>

      {/* Live Notification Strip */}
      {phase === "AUCTION_BID" && (
        <motion.div
          initial={{ opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          data-testid="trade-notification-banner"
          className={`px-2.5 py-1.5 text-[10px] sm:text-[11px] font-bold text-center border-b shrink-0 ${
            !isInitiator
              ? "bg-amber-100 text-amber-950 border-amber-300"
              : "bg-sky-50 text-sky-900 border-sky-200"
          }`}
        >
          {!isInitiator
            ? "A player has offered a ticket! You can trade too."
            : `Live trading open (${secondsLeft}s) — waiting for opponent tickets…`}
        </motion.div>
      )}
      {phase === "AUCTION_REVIEW" && (
        <div
          data-testid="trade-closed-banner"
          className="px-2.5 py-1.5 text-[10px] sm:text-[11px] font-bold text-center bg-emerald-100 text-emerald-950 border-b border-emerald-300 shrink-0"
        >
          {isInitiator
            ? auction.proposals.length > 0
              ? "Trading window closed! Tap an offer below & Confirm Trade."
              : "Trading window closed with no offers. Retrieve your ticket."
            : `Trading window closed! Waiting for ${initiator?.nickname ?? "host"} to confirm…`}
        </div>
      )}

      {/* Scrollable Box Body */}
      <div className="flex-1 min-h-0 overflow-y-auto p-2 space-y-2 text-xs">
        {/* Slot 1: Original Offered Ticket */}
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[9.5px] font-extrabold uppercase tracking-wider text-slate-500">
            <span>Offered ({initiator?.playerId === selfId ? "Yours" : initiator?.nickname})</span>
            {offeredTile && isInitiator && phase !== "AUCTION_SELECT" && (
              <button
                type="button"
                data-testid="retrieve-offered-btn"
                onClick={onRemoveOffer}
                className="text-rose-600 hover:underline font-bold"
              >
                Retrieve
              </button>
            )}
          </div>

          <AnimatePresence mode="wait">
            {offeredTile ? (
              <TicketChipCard
                key={`offered-${offeredTile.index}`}
                tile={offeredTile}
                ownerName={initiator?.playerId === selfId ? "You" : initiator?.nickname ?? "Player"}
                highlightColor="amber"
                badge="IN BOX"
              />
            ) : (
              <div
                key="offer-dropzone"
                data-testid="offer-dropzone"
                onDragOver={(e) => {
                  if (isInitiator && phase === "AUCTION_SELECT") {
                    e.preventDefault();
                    setDragOverZone("offer");
                  }
                }}
                onDragLeave={() => setDragOverZone(null)}
                onDrop={(e) => handleDrop("offer", e)}
                className={`rounded-lg border-2 border-dashed p-2.5 text-center text-[11px] transition ${
                  dragOverZone === "offer"
                    ? "border-amber-500 bg-amber-50 text-amber-900"
                    : "border-slate-300 bg-white text-slate-500"
                }`}
              >
                {isInitiator
                  ? "Drag a ticket here or tap one below to offer"
                  : `Waiting for ${initiator?.nickname ?? "player"} to drop a ticket…`}
              </div>
            )}
          </AnimatePresence>
        </div>

        {/* Slot 2: Opponent Contributed Tickets (also accepts drag-drop replacements anytime during AUCTION_BID) */}
        {phase !== "AUCTION_SELECT" && (
          <div
            onDragOver={(e) => {
              if (!isInitiator && phase === "AUCTION_BID" && !isSpectator) {
                e.preventDefault();
                setDragOverZone("bid");
              }
            }}
            onDragLeave={() => setDragOverZone(null)}
            onDrop={(e) => handleDrop("bid", e)}
            className={`space-y-1 rounded-lg transition ${
              dragOverZone === "bid" ? "ring-2 ring-amber-400 bg-amber-50/40 p-1" : ""
            }`}
          >
            <div className="text-[9.5px] font-extrabold uppercase tracking-wider text-slate-500 flex items-center justify-between">
              <span>Opponent Tickets ({auction.proposals.length})</span>
              {showOpponentGlow && (
                <span className="inline-flex items-center gap-0.5 text-amber-600 font-bold">
                  <Sparkles className="w-2.5 h-2.5" /> Eligible Glow
                </span>
              )}
            </div>

            {!isInitiator &&
              phase === "AUCTION_BID" &&
              !isSpectator &&
              selfTradableTiles.length > 0 &&
              !myBid && (
                <div
                  data-testid="bid-dropzone"
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOverZone("bid");
                  }}
                  onDragLeave={() => setDragOverZone(null)}
                  onDrop={(e) => handleDrop("bid", e)}
                  className={`rounded-lg border-2 border-dashed p-1.5 text-center text-[10px] font-semibold transition ${
                    dragOverZone === "bid"
                      ? "border-amber-500 bg-amber-50 text-amber-950"
                      : "border-amber-400/75 bg-amber-50/40 text-slate-700"
                  }`}
                >
                  Drag a glowing ticket here or tap below to join!
                </div>
              )}

            <div className="space-y-1.5">
              <AnimatePresence>
                {auction.proposals.length === 0 ? (
                  <div className="text-[11px] text-slate-400 text-center py-2 bg-white rounded-lg border border-slate-200">
                    No opponent tickets added yet.
                  </div>
                ) : (
                  auction.proposals.map((prop) => {
                    const bidder = players.find((p) => p.playerId === prop.bidderId);
                    const tile = tiles[prop.tileIndex];
                    if (!tile) return null;
                    const isMine = prop.bidderId === selfId;
                    const isSelected = auction.selectedBidderId === prop.bidderId;

                    return (
                      <div
                        key={`${prop.bidderId}-${prop.tileIndex}`}
                        data-testid={`trade-proposal-${prop.bidderId}`}
                        onClick={() => {
                          if (isInitiator && phase === "AUCTION_REVIEW") {
                            onSelectTarget(isSelected ? null : prop.bidderId);
                          }
                        }}
                        className={
                          isInitiator && phase === "AUCTION_REVIEW"
                            ? "cursor-pointer"
                            : ""
                        }
                      >
                        <TicketChipCard
                          tile={tile}
                          ownerName={isMine ? "You" : bidder?.nickname ?? "Opponent"}
                          highlightColor={isSelected ? "emerald" : isMine ? "amber" : undefined}
                          badge={isSelected ? "SELECTED ✓" : undefined}
                          actionBtn={
                            isMine && phase === "AUCTION_BID" ? (
                              <button
                                type="button"
                                data-testid="withdraw-bid-btn"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onWithdrawBid();
                                }}
                                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-rose-100 hover:bg-rose-200 text-rose-700 font-bold text-[9px]"
                              >
                                <Trash2 className="w-2.5 h-2.5" /> Remove
                              </button>
                            ) : isInitiator && phase === "AUCTION_REVIEW" ? (
                              <span
                                className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                                  isSelected
                                    ? "bg-emerald-600 text-white"
                                    : "bg-slate-200 text-slate-700"
                                }`}
                              >
                                {isSelected ? "Picked" : "Select"}
                              </span>
                            ) : undefined
                          }
                        />
                      </div>
                    );
                  })
                )}
              </AnimatePresence>
            </div>
          </div>
        )}

        {/* Interactive Drag/Tap Eligible Inventory */}
        {((phase === "AUCTION_SELECT" && isInitiator) ||
          (phase === "AUCTION_BID" && !isInitiator && !isSpectator)) &&
          selfTradableTiles.length > 0 && (
            <div className="space-y-1">
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                Your Eligible Tickets (Drag or Tap)
              </div>
              <div className="grid grid-cols-2 gap-1.5">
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
                      className={`rounded-lg border px-2 py-1.5 text-left bg-white transition flex items-center justify-between gap-1 ${
                        alreadyInBox
                          ? "border-emerald-500 bg-emerald-50 ring-2 ring-emerald-400/50"
                          : showOpponentGlow
                          ? "border-amber-400 bg-amber-50/35 ring-2 ring-amber-400/75 shadow-[0_0_12px_rgba(251,191,36,0.55)] animate-pulse hover:bg-amber-50"
                          : "border-slate-300 hover:bg-slate-100"
                      }`}
                    >
                      <span className="flex items-center gap-1.5 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-sm shrink-0"
                          style={{ backgroundColor: colorHex }}
                        />
                        <span className="font-bold truncate text-[10px]">{t.name}</span>
                      </span>
                      <span className="font-mono-tabular text-[10px] font-bold text-slate-600 shrink-0">
                        ${t.price}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
      </div>

      {/* Footer Action Bar */}
      <div className="p-2 bg-slate-100 border-t border-slate-200 flex items-center gap-2 shrink-0">
        {isInitiator && phase === "AUCTION_REVIEW" ? (
          <>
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
                className="flex-1 min-h-[34px] rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white text-xs font-extrabold flex items-center justify-center gap-1 transition"
              >
                <Check className="w-3.5 h-3.5" />
                {auction.selectedBidderId ? "Confirm Trade" : "Select Ticket Above"}
              </button>
            ) : (
              <button
                type="button"
                data-testid="retrieve-empty-trade-btn"
                onClick={onRemoveOffer}
                className="flex-1 min-h-[34px] rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-xs font-extrabold"
              >
                Retrieve Ticket
              </button>
            )}
            <button
              type="button"
              onClick={onCancel}
              aria-label="Close trade box"
              className="min-h-[34px] px-2.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1"
            >
              <X className="w-3.5 h-3.5" /> Cancel
            </button>
          </>
        ) : isInitiator ? (
          <button
            type="button"
            data-testid="cancel-trade-box-btn"
            onClick={onCancel}
            className="w-full min-h-[32px] rounded-lg bg-white border border-slate-300 hover:bg-slate-200 text-slate-700 text-xs font-bold"
          >
            {phase === "AUCTION_SELECT" ? "Close Trading Box" : "Retrieve & Cancel"}
          </button>
        ) : (
          <div className="w-full text-center text-[10px] font-semibold text-slate-500 py-1">
            {phase === "AUCTION_BID"
              ? "Trade box closes when timer reaches 0s"
              : `${initiator?.nickname ?? "Player"} makes the final selection`}
          </div>
        )}
      </div>
    </div>
  );
}
