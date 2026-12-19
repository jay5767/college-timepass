import { Building2, Check, Coins, DollarSign, Home, Lock, X } from "lucide-react";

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
  green: "#8bc34a",
  light_blue: "#63b3ed",
  magenta: "#d9468f",
  orange: "#f59e0b",
  teal: "#10b981",
  brown: "#92572b",
  purple: "#8b5cf6",
  coral_red: "#f45b4f",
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

  const cityRows =
    tile.kind === "city"
      ? [
          { label: "Base rent", mult: 1, active: tile.ownerId && !tile.ownsFullBlock && tile.level === 0 },
          { label: "Full color block", mult: 2, active: tile.ownerId && tile.ownsFullBlock && tile.level === 0 },
          { label: "1 House", mult: 3, active: tile.level === 1 },
          { label: "2 Houses", mult: 6, active: tile.level === 2 },
          { label: "3 Houses", mult: 10, active: tile.level === 3 },
          { label: "4 Houses", mult: 14, active: tile.level === 4 },
          { label: "Hotel (Max)", mult: 18, active: tile.level === 5 },
        ]
      : [];

  return (
    <div
      data-testid="business-property-card"
      className="w-full h-full bg-white text-slate-900 rounded-xl shadow-lg border border-slate-300 flex flex-col overflow-hidden"
    >
      {/* Header band */}
      <div
        style={{ backgroundColor: headerHex }}
        className="px-3 py-2 text-white flex items-center justify-between gap-2 shrink-0"
      >
        <div className="min-w-0">
          <div className="text-xs sm:text-sm font-bold uppercase tracking-wide truncate">
            {tile.name}
          </div>
          <div className="text-[10px] opacity-90 font-mono-tabular">
            {tile.kind === "city"
              ? `Price $${tile.price} • House $${tile.housePrice}`
              : tile.kind === "public"
              ? `Public Property • Price $${tile.price}`
              : "Corner Space"}
          </div>
        </div>
        {!isBuyPromptForThisTile && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close card"
            className="w-6 h-6 rounded-full bg-black/25 hover:bg-black/40 flex items-center justify-center text-white shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-2.5 sm:p-3 space-y-2 text-[11px] sm:text-xs">
        <div className="flex items-center justify-between rounded-lg bg-slate-100 px-2.5 py-1.5">
          <span className="text-slate-600 font-medium">Owner</span>
          {tile.ownerId ? (
            <span className="inline-flex items-center gap-1.5 font-bold">
              <span
                className="w-2.5 h-2.5 rounded-full"
                style={{ backgroundColor: tile.ownerColor ?? "#64748b" }}
              />
              <span>{isOwner ? `${tile.ownerNickname} (You)` : tile.ownerNickname}</span>
            </span>
          ) : (
            <span className="text-slate-500 font-mono-tabular">Unowned</span>
          )}
        </div>

        {tile.kind === "city" && (
          <div className="rounded-lg border border-slate-200 divide-y divide-slate-100">
            {cityRows.map((row) => (
              <div
                key={row.label}
                className={`flex items-center justify-between px-2.5 py-1 ${
                  row.active ? "bg-emerald-50 font-bold text-emerald-800" : "text-slate-700"
                }`}
              >
                <span>{row.label}</span>
                <span className="font-mono-tabular">${tile.baseRent * row.mult}</span>
              </div>
            ))}
          </div>
        )}

        {tile.kind === "public" && (
          <div className="rounded-lg border border-slate-200 divide-y divide-slate-100">
            {[1, 2, 3, 4].map((count) => (
              <div
                key={count}
                className={`flex items-center justify-between px-2.5 py-1 ${
                  tile.ownerId && tile.currentRent === count * 25
                    ? "bg-emerald-50 font-bold text-emerald-800"
                    : "text-slate-700"
                }`}
              >
                <span>
                  {count} Public propert{count === 1 ? "y" : "ies"}
                </span>
                <span className="font-mono-tabular">${count * 25}</span>
              </div>
            ))}
          </div>
        )}

        {/* Buy / Skip prompt */}
        {isBuyPromptForThisTile && isMyTurn && (
          <div className="pt-1 flex items-center gap-2">
            <button
              type="button"
              data-testid="business-buy-btn"
              disabled={!canAffordBuy}
              onClick={onBuy}
              className="flex-1 min-h-[36px] px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 text-white font-bold flex items-center justify-center gap-1"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Buy ${tile.price}</span>
            </button>
            <button
              type="button"
              data-testid="business-skip-buy-btn"
              onClick={onSkipBuy}
              className="min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-100 hover:bg-slate-200 font-semibold text-slate-800"
            >
              Skip
            </button>
          </div>
        )}

        {/* Owner Build / Sell Actions */}
        {isOwner && !isBuyPromptForThisTile && (
          <div className="space-y-1.5 pt-1">
            {tile.kind === "city" && (
              <div className="space-y-1">
                <button
                  type="button"
                  data-testid="business-build-btn"
                  disabled={!tile.canBuild}
                  onClick={onBuild}
                  className="w-full min-h-[34px] px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-500 text-white font-bold flex items-center justify-center gap-1.5"
                >
                  {tile.level === 4 ? (
                    <Building2 className="w-3.5 h-3.5" />
                  ) : (
                    <Home className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {tile.level >= 5
                      ? "Hotel Maxed"
                      : tile.level === 4
                      ? `Upgrade Hotel ($${tile.housePrice})`
                      : `Build House #${tile.level + 1} ($${tile.housePrice})`}
                  </span>
                </button>
                {!tile.canBuild && tile.buildBlockedReason && (
                  <p className="text-[10px] text-amber-700 flex items-center gap-1">
                    <Lock className="w-3 h-3 shrink-0" />
                    <span>{tile.buildBlockedReason}</span>
                  </p>
                )}
              </div>
            )}

            <div className="grid grid-cols-2 gap-1.5">
              {tile.kind === "city" && (
                <button
                  type="button"
                  data-testid="business-sell-building-btn"
                  disabled={!tile.canSellBuilding}
                  onClick={onSellBuilding}
                  title={tile.sellBuildingBlockedReason ?? undefined}
                  className="min-h-[32px] px-2 py-1 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 disabled:opacity-45 font-semibold text-slate-800 flex items-center justify-center gap-1"
                >
                  <Coins className="w-3 h-3" />
                  <span>Sell Bldg +${sellBuildingRefund}</span>
                </button>
              )}
              <button
                type="button"
                data-testid="business-sell-prop-btn"
                disabled={!tile.canSellProperty}
                onClick={onSellProperty}
                title={tile.sellPropertyBlockedReason ?? undefined}
                className={`${
                  tile.kind !== "city" ? "col-span-2" : ""
                } min-h-[32px] px-2 py-1 rounded-lg border border-rose-300 bg-rose-50 hover:bg-rose-100 disabled:opacity-45 font-semibold text-rose-800 flex items-center justify-center gap-1`}
              >
                <DollarSign className="w-3 h-3" />
                <span>Sell Prop +${sellPrice}</span>
              </button>
            </div>
            {!tile.canSellProperty && tile.sellPropertyBlockedReason && (
              <p className="text-[10px] text-rose-700">{tile.sellPropertyBlockedReason}</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
