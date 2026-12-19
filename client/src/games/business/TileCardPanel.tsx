import { Building2, Home, Lock, Store, X } from "lucide-react";

export interface BusinessTilePublic {
  index: number;
  name: string;
  kind: "start" | "city" | "public" | "chance" | "jail" | "auction";
  publicKind?: "transport" | "utility";
  color?: string;
  price: number;
  baseRent: number;
  housePrice: number;
  ownerId: string | null;
  ownerColor: string | null;
  ownerNickname: string | null;
  level: number;
  currentRent: number;
  ownsFullBlock: boolean;
  canBuild: boolean;
  buildBlockedReason: string | null;
  canSellBuilding: boolean;
  sellBuildingBlockedReason: string | null;
  canSellProperty: boolean;
  sellPropertyBlockedReason: string | null;
}

const BLOCK_HEX_UI: Record<string, string> = {
  green: "#7cb342",
  light_blue: "#4ea3e3",
  magenta: "#b83b72",
  orange: "#d19c2a",
  teal: "#0e806f",
  brown: "#854d27",
  purple: "#7c4dff",
  coral_red: "#df4e40",
};

interface TileCardPanelProps {
  tile: BusinessTilePublic;
  selfId: string;
  isMyTurn: boolean;
  isBuyPromptForThisTile: boolean;
  canAffordBuy: boolean;
  onBuy: () => void;
  onSkipBuy: () => void;
  onBuild: () => void;
  onSellBuilding: () => void;
  onSellProperty: () => void;
  onClose: () => void;
}

export function TileCardPanel({
  tile,
  selfId,
  isMyTurn,
  isBuyPromptForThisTile,
  canAffordBuy,
  onBuy,
  onSkipBuy,
  onBuild,
  onSellBuilding,
  onSellProperty,
  onClose,
}: TileCardPanelProps) {
  const isOwner = tile.ownerId === selfId;
  const headerHex = tile.color ? BLOCK_HEX_UI[tile.color] ?? "#475569" : "#334155";
  const sellPrice = Math.round(tile.price * 0.8);
  const sellBuildingRefund = Math.round(tile.housePrice * 0.8);
  const displayRent = tile.ownerId ? tile.currentRent : tile.baseRent;

  return (
    <div
      data-testid="business-property-card"
      className="w-[88%] max-w-[238px] max-h-[94%] bg-white text-slate-900 rounded-xl shadow-[0_14px_34px_rgba(0,0,0,0.38)] border border-black/15 flex flex-col overflow-hidden"
    >
      {/* Solid Colored Header Band */}
      <div
        style={{ backgroundColor: headerHex }}
        className="relative px-3 py-2 text-white text-center shrink-0"
      >
        <div className="text-xs sm:text-sm font-extrabold uppercase tracking-wider truncate px-4">
          {tile.name}
        </div>
        {!isBuyPromptForThisTile && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close card"
            className="absolute right-2 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full bg-black/20 hover:bg-black/35 flex items-center justify-center text-white"
          >
            <X className="w-3 h-3" />
          </button>
        )}
      </div>

      {/* Compact Body matching screenshot layout */}
      <div className="p-2.5 sm:p-3 space-y-2.5 text-center overflow-y-auto">
        {/* 3-Column Price / Rent / Sell Price */}
        <div className="grid grid-cols-3 gap-1 pt-0.5">
          <div>
            <div className="text-[10px] sm:text-[11px] text-slate-500 font-medium">Price</div>
            <div className="text-xs sm:text-sm font-extrabold font-mono-tabular text-slate-900">
              ${tile.price}
            </div>
          </div>
          <div>
            <div className="text-[10px] sm:text-[11px] text-slate-500 font-medium">Rent</div>
            <div className="text-xs sm:text-sm font-extrabold font-mono-tabular text-slate-900">
              ${displayRent}
            </div>
          </div>
          <div>
            <div className="text-[10px] sm:text-[11px] text-slate-500 font-medium">Sell Price</div>
            <div className="text-xs sm:text-sm font-extrabold font-mono-tabular text-slate-900">
              ${sellPrice}
            </div>
          </div>
        </div>

        {/* Building tier bonus icons row OR Public hubs tier row */}
        {tile.kind === "city" ? (
          <>
            <div className="grid grid-cols-3 gap-1 py-1 rounded-lg bg-slate-50 border border-slate-100">
              <div className="flex flex-col items-center gap-0.5">
                <span className="text-[10px] font-bold font-mono-tabular text-slate-500">
                  +${tile.baseRent * 2}
                </span>
                <Home
                  className={`w-4 h-4 ${
                    tile.level >= 1 && tile.level < 3 ? "text-emerald-600" : "text-emerald-500/75"
                  }`}
                />
                <span className="text-[9px] text-slate-400">1 House</span>
              </div>
              <div className="flex flex-col items-center gap-0.5">
                <span className="text-[10px] font-bold font-mono-tabular text-slate-500">
                  +${tile.baseRent * 9}
                </span>
                <Store
                  className={`w-4 h-4 ${
                    tile.level >= 3 && tile.level < 5 ? "text-amber-600" : "text-amber-500/75"
                  }`}
                />
                <span className="text-[9px] text-slate-400">3 Houses</span>
              </div>
              <div className="flex flex-col items-center gap-0.5">
                <span className="text-[10px] font-bold font-mono-tabular text-slate-500">
                  +${tile.baseRent * 17}
                </span>
                <Building2
                  className={`w-4 h-4 ${
                    tile.level === 5 ? "text-rose-600" : "text-rose-500/75"
                  }`}
                />
                <span className="text-[9px] text-slate-400">Hotel</span>
              </div>
            </div>

            <div className="text-[11px] sm:text-xs text-slate-700 font-medium">
              Each building costs{" "}
              <span className="font-extrabold font-mono-tabular text-slate-900">
                ${tile.housePrice}
              </span>
            </div>
          </>
        ) : (
          <div className="grid grid-cols-4 gap-1 py-1.5 rounded-lg bg-slate-50 border border-slate-100 text-[10px]">
            {[1, 2, 3, 4].map((n) => (
              <div
                key={n}
                className={
                  tile.ownerId && tile.currentRent === n * 25
                    ? "font-extrabold text-emerald-700"
                    : "text-slate-600"
                }
              >
                <div>{n} Owned</div>
                <div className="font-mono-tabular">${n * 25}</div>
              </div>
            ))}
          </div>
        )}

        {/* Owner indicator when inspected by non-owner or outside Buy prompt */}
        {tile.ownerId && !isBuyPromptForThisTile && (
          <div className="flex items-center justify-center gap-1.5 text-[11px] font-semibold text-slate-700">
            <span
              className="w-2.5 h-2.5 rounded-full border border-black/15"
              style={{ backgroundColor: tile.ownerColor ?? "#64748b" }}
            />
            <span>
              Owned by {isOwner ? "You" : tile.ownerNickname}
              {tile.level === 5
                ? " · Hotel"
                : tile.level > 0
                ? ` · ${tile.level} House${tile.level > 1 ? "s" : ""}`
                : ""}
            </span>
          </div>
        )}

        {/* Buy / Pass Buttons */}
        {isBuyPromptForThisTile && isMyTurn && (
          <div className="grid grid-cols-2 gap-2 pt-0.5">
            <button
              type="button"
              data-testid="business-skip-buy-btn"
              onClick={onSkipBuy}
              className="min-h-[36px] rounded-md bg-slate-300 hover:bg-slate-400 text-white text-xs font-extrabold uppercase tracking-wide transition"
            >
              PASS
            </button>
            <button
              type="button"
              data-testid="business-buy-btn"
              disabled={!canAffordBuy}
              onClick={onBuy}
              className="min-h-[36px] rounded-md bg-[#1d9bf0] hover:bg-sky-500 disabled:opacity-45 text-white text-xs font-extrabold uppercase tracking-wide shadow transition"
            >
              BUY
            </button>
          </div>
        )}

        {/* Owner Sell / Build Actions (press owned ticket to sell or build) */}
        {isOwner && !isBuyPromptForThisTile && (
          <div className="space-y-1.5 pt-0.5">
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                data-testid="business-sell-prop-btn"
                disabled={!tile.canSellProperty}
                onClick={onSellProperty}
                className="min-h-[34px] px-2 rounded-md bg-rose-500 hover:bg-rose-600 disabled:bg-slate-200 disabled:text-slate-400 text-white text-[11px] font-extrabold uppercase tracking-wide transition"
              >
                SELL +${sellPrice}
              </button>
              {tile.kind === "city" ? (
                <button
                  type="button"
                  data-testid="business-build-btn"
                  disabled={!tile.canBuild}
                  onClick={onBuild}
                  className="min-h-[34px] px-2 rounded-md bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-400 text-white text-[11px] font-extrabold uppercase tracking-wide transition"
                >
                  {tile.level >= 5
                    ? "MAXED"
                    : tile.level === 4
                    ? `HOTEL $${tile.housePrice}`
                    : `BUILD $${tile.housePrice}`}
                </button>
              ) : (
                <div className="flex items-center justify-center text-[10px] text-slate-400">
                  No buildings
                </div>
              )}
            </div>

            {tile.kind === "city" && tile.level > 0 && (
              <button
                type="button"
                data-testid="business-sell-building-btn"
                disabled={!tile.canSellBuilding}
                onClick={onSellBuilding}
                className="w-full min-h-[30px] rounded-md border border-slate-300 bg-slate-100 hover:bg-slate-200 disabled:opacity-45 text-[11px] font-bold text-slate-800"
              >
                Sell Building (+${sellBuildingRefund})
              </button>
            )}

            {(!tile.canBuild || !tile.canSellProperty) && (
              <p className="text-[10px] text-slate-500 flex items-center justify-center gap-1 leading-tight">
                <Lock className="w-3 h-3 shrink-0" />
                <span>
                  {!tile.canSellProperty
                    ? tile.sellPropertyBlockedReason
                    : tile.buildBlockedReason}
                </span>
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
