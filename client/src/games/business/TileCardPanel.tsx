import { Building2, Home, Lock, Store, X } from "lucide-react";

export interface BusinessTilePublic {
  index: number;
  name: string;
  kind:
    | "start"
    | "city"
    | "public"
    | "chance"
    | "jail"
    | "auction"
    | "tax"
    | "free_parking"
    | "go_to_jail";
  publicKind?: "transport" | "utility";
  color?: string;
  price: number;
  baseRent: number;
  housePrice: number;
  rents?: [number, number, number, number, number, number];
  taxAmount?: number;
  deckKind?: "Chance" | "Community Chest";
  subtitle?: string;
  ownerId: string | null;
  ownerColor: string | null;
  ownerNickname: string | null;
  level: number;
  mortgaged?: boolean;
  mortgageValue?: number;
  unmortgageCost?: number;
  currentRent: number;
  ownsFullBlock: boolean;
  canBuild: boolean;
  buildBlockedReason: string | null;
  canSellBuilding: boolean;
  sellBuildingBlockedReason: string | null;
  canSellProperty: boolean;
  sellPropertyBlockedReason: string | null;
  canMortgage?: boolean;
  mortgageBlockedReason?: string | null;
  canUnmortgage?: boolean;
  unmortgageBlockedReason?: string | null;
}

export const BLOCK_HEX_UI: Record<string, string> = {
  green: "#6cb43f",
  light_blue: "#48b6ed",
  magenta: "#ba3b71",
  orange: "#ec9233",
  teal: "#0e8e79",
  brown: "#8c4b23",
  purple: "#8f54c4",
  coral_red: "#e35643",
  pink: "#d9468f",
  red: "#dc2626",
  yellow: "#eab308",
  dark_blue: "#1d4ed8",
};

interface TileCardPanelProps {
  tile: BusinessTilePublic;
  rulesMode: "monopoly" | "bankroll" | "bankroll_in";
  currency?: string;
  selfId: string;
  isMyTurn: boolean;
  isBuyPromptForThisTile: boolean;
  canAffordBuy: boolean;
  onBuy: () => void;
  onSkipBuy: () => void;
  onBuild: () => void;
  onSellBuilding: () => void;
  onSellProperty: () => void;
  onMortgage: () => void;
  onUnmortgage: () => void;
  onClose: () => void;
}

export function TileCardPanel({
  tile,
  rulesMode,
  currency,
  selfId,
  isMyTurn,
  isBuyPromptForThisTile,
  canAffordBuy,
  onBuy,
  onSkipBuy,
  onBuild,
  onSellBuilding,
  onSellProperty,
  onMortgage,
  onUnmortgage,
  onClose,
}: TileCardPanelProps) {
  const isOwner = tile.ownerId === selfId;
  const cur = currency ?? (rulesMode === "monopoly" || rulesMode === "bankroll_in" ? "₹" : "$");
  const headerHex = tile.color
    ? BLOCK_HEX_UI[tile.color] ?? "#475569"
    : tile.publicKind === "utility"
    ? "#d97706"
    : tile.index === 4
    ? "#0284c7"
    : tile.index === 24
    ? "#ea580c"
    : "#0f766e";
  const isLightHeader = tile.color === "yellow" || tile.color === "light_blue";
  const sellPrice =
    rulesMode === "monopoly"
      ? tile.mortgageValue ?? Math.round(tile.price * 0.5)
      : Math.round(tile.price * 0.8);
  const sellBuildingRefund = Math.round(
    tile.housePrice * (rulesMode === "monopoly" ? 0.5 : 0.8)
  );
  const displayRent = tile.ownerId
    ? tile.currentRent
    : tile.rents
    ? tile.rents[0]
    : tile.baseRent;

  return (
    <div
      data-testid="business-property-card"
      className="w-[90%] max-w-[258px] max-h-[95%] bg-white text-slate-900 rounded-xl shadow-[0_14px_34px_rgba(0,0,0,0.38)] border border-black/20 flex flex-col overflow-hidden z-20"
    >
      {/* Solid Colored Header Band */}
      <div
        style={{ backgroundColor: headerHex }}
        className={`relative px-3 py-2 text-center shrink-0 ${
          isLightHeader ? "text-slate-950" : "text-white"
        }`}
      >
        <div className="text-xs sm:text-sm font-extrabold uppercase tracking-wider truncate px-4">
          {tile.name}
        </div>
        {tile.mortgaged && (
          <div className="text-[9px] font-black uppercase tracking-widest opacity-90">
            MORTGAGED ({cur}0 RENT)
          </div>
        )}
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

      {/* Body */}
      <div className="p-2.5 sm:p-3 space-y-2 text-center overflow-y-auto">
        <div className="grid grid-cols-3 gap-1 pt-0.5">
          <div>
            <div className="text-[10px] text-slate-500 font-medium">Price</div>
            <div className="text-xs sm:text-sm font-extrabold font-mono-tabular text-slate-900">
              {cur}{tile.price}
            </div>
          </div>
          <div>
            <div className="text-[10px] text-slate-500 font-medium">Rent</div>
            <div className="text-xs sm:text-sm font-extrabold font-mono-tabular text-slate-900">
              {tile.kind === "public" && tile.publicKind === "utility" && !tile.ownerId
                ? "4× / 10×"
                : `${cur}${displayRent}`}
            </div>
          </div>
          <div>
            <div className="text-[10px] text-slate-500 font-medium">
              {rulesMode === "monopoly" ? "Mortgage" : "Sell Price"}
            </div>
            <div className="text-xs sm:text-sm font-extrabold font-mono-tabular text-slate-900">
              {cur}{sellPrice}
            </div>
          </div>
        </div>

        {/* Business Game Full Title Deed Rent Table OR Bankroll Summary */}
        {tile.kind === "city" && tile.rents ? (
          <div className="rounded-lg bg-slate-50 border border-slate-200 px-2.5 py-1.5 text-[10px] sm:text-[11px] space-y-0.5 font-mono-tabular">
            <div className="flex justify-between text-slate-600">
              <span>Rent (Base / Full Set)</span>
              <span className="font-bold text-slate-900">
                {cur}{tile.rents[0]} / {cur}{tile.rents[0] * 2}
              </span>
            </div>
            {["1 House", "2 Houses", "3 Houses", "4 Houses", "HOTEL"].map((label, idx) => {
              const lvl = idx + 1;
              const active = tile.level === lvl;
              return (
                <div
                  key={label}
                  className={`flex justify-between ${
                    active ? "font-black text-emerald-700" : "text-slate-600"
                  }`}
                >
                  <span>{label}</span>
                  <span>{cur}{tile.rents![lvl]}</span>
                </div>
              );
            })}
            <div className="border-t border-slate-200 pt-1 mt-1 flex justify-between text-slate-700 font-sans font-semibold">
              <span>House Cost</span>
              <span className="font-mono-tabular">{cur}{tile.housePrice} each</span>
            </div>
          </div>
        ) : tile.kind === "city" ? (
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
        ) : rulesMode === "monopoly" && tile.publicKind === "utility" ? (
          <div className="rounded-lg bg-slate-50 border border-slate-200 p-2 text-[10px] text-slate-700 space-y-1">
            <div>If 1 Utility is owned: rent is <strong>4× dice roll</strong>.</div>
            <div>If both Utilities are owned: rent is <strong>10× dice roll</strong>.</div>
          </div>
        ) : rulesMode === "monopoly" ? (
          <div className="grid grid-cols-4 gap-1 py-1.5 rounded-lg bg-slate-50 border border-slate-100 text-[10px]">
            {[25, 50, 100, 200].map((rentVal, idx) => (
              <div
                key={rentVal}
                className={
                  tile.ownerId && tile.currentRent === rentVal
                    ? "font-extrabold text-emerald-700"
                    : "text-slate-600"
                }
              >
                <div>{idx + 1} RR</div>
                <div className="font-mono-tabular">{cur}{rentVal}</div>
              </div>
            ))}
          </div>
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

        {/* Owner indicator */}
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
                ? ` · ${tile.level}H`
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
              className="min-h-[36px] rounded-md bg-slate-400 hover:bg-slate-500 text-white text-xs font-extrabold uppercase tracking-wide transition"
            >
              {rulesMode === "monopoly" ? "AUCTION" : "PASS"}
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

        {/* Owner Management Actions */}
        {isOwner && !isBuyPromptForThisTile && (
          <div className="space-y-1.5 pt-0.5">
            <div className="grid grid-cols-2 gap-1.5">
              {rulesMode === "monopoly" ? (
                tile.mortgaged ? (
                  <button
                    type="button"
                    data-testid="business-unmortgage-btn"
                    disabled={!tile.canUnmortgage}
                    onClick={onUnmortgage}
                    className="min-h-[34px] px-2 rounded-md bg-amber-600 hover:bg-amber-700 disabled:bg-slate-200 disabled:text-slate-400 text-white text-[10px] font-extrabold uppercase tracking-wide transition"
                  >
                    REDEEM -{cur}{tile.unmortgageCost ?? Math.ceil(sellPrice * 1.1)}
                  </button>
                ) : (
                  <button
                    type="button"
                    data-testid="business-mortgage-btn"
                    disabled={!tile.canMortgage}
                    onClick={onMortgage}
                    className="min-h-[34px] px-2 rounded-md bg-rose-500 hover:bg-rose-600 disabled:bg-slate-200 disabled:text-slate-400 text-white text-[10px] font-extrabold uppercase tracking-wide transition"
                  >
                    MORTGAGE +{cur}{sellPrice}
                  </button>
                )
              ) : (
                <button
                  type="button"
                  data-testid="business-sell-prop-btn"
                  disabled={!tile.canSellProperty}
                  onClick={onSellProperty}
                  className="min-h-[34px] px-2 rounded-md bg-rose-500 hover:bg-rose-600 disabled:bg-slate-200 disabled:text-slate-400 text-white text-[11px] font-extrabold uppercase tracking-wide transition"
                >
                  SELL +${sellPrice}
                </button>
              )}

              {tile.kind === "city" ? (
                <button
                  type="button"
                  data-testid="business-build-btn"
                  disabled={!tile.canBuild}
                  onClick={onBuild}
                  className="min-h-[34px] px-2 rounded-md bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-400 text-white text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wide transition"
                >
                  {tile.level >= 5
                    ? "MAXED"
                    : tile.level === 4
                    ? `HOTEL ${cur}${tile.housePrice}`
                    : `BUILD ${cur}${tile.housePrice}`}
                </button>
              ) : (
                <div className="min-h-[34px] rounded-md bg-slate-100 text-slate-400 text-[10px] font-semibold flex items-center justify-center">
                  No Buildings
                </div>
              )}
            </div>

            {tile.level > 0 && (
              <button
                type="button"
                data-testid="business-sell-building-btn"
                disabled={!tile.canSellBuilding}
                onClick={onSellBuilding}
                className="w-full min-h-[28px] rounded-md bg-amber-100 hover:bg-amber-200 disabled:opacity-50 text-amber-900 text-[11px] font-bold transition"
              >
                Sell {tile.level === 5 ? "Hotel" : "1 House"} (+{cur}{sellBuildingRefund})
              </button>
            )}

            {isMyTurn && tile.kind === "city" && !tile.canBuild && tile.buildBlockedReason && (
              <div className="flex items-center justify-center gap-1 text-[10px] text-slate-500 leading-tight">
                <Lock className="w-3 h-3 shrink-0" />
                <span>{tile.buildBlockedReason}</span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
