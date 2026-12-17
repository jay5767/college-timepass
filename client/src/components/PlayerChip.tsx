import { Crown, Check, WifiOff, Eye, X } from "lucide-react";
import type { RoomPlayer } from "@ctp/shared";
import { PlayerAvatar } from "./PlayerAvatar";

interface PlayerChipProps {
  player: RoomPlayer;
  isSelf?: boolean;
  score?: number;
  statusIcon?: "check" | "cross" | null;
  eliminated?: boolean;
  canKick?: boolean;
  onKick?: () => void;
  extraBadge?: string;
}

export function PlayerChip({
  player,
  isSelf = false,
  score,
  statusIcon = null,
  eliminated = false,
  canKick = false,
  onKick,
  extraBadge,
}: PlayerChipProps) {
  return (
    <div
      className={`flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border transition-opacity ${
        player.connected
          ? "border-solid border-[var(--border)] bg-[var(--bg)]"
          : "border-dashed border-[var(--border)] bg-[var(--surface)] opacity-60"
      } ${isSelf ? "border-[var(--text)]" : ""}`}
    >
      <div className="flex items-center gap-3 min-w-0">
        <PlayerAvatar avatarId={player.avatarId} initials={player.initials} size="sm" />
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span
              className={`text-sm font-medium truncate ${
                eliminated ? "line-through text-[var(--muted)]" : ""
              }`}
            >
              {player.nickname}
            </span>
            {isSelf && (
              <span className="text-[11px] uppercase tracking-wider px-1.5 py-0.5 rounded border border-[var(--border)] text-[var(--muted)]">
                You
              </span>
            )}
            {player.isHost && (
              <Crown className="w-3.5 h-3.5 shrink-0" aria-label="Host" />
            )}
          </div>
          {(extraBadge || !player.connected || player.spectator) && (
            <div className="flex items-center gap-2 text-xs text-[var(--muted)]">
              {!player.connected && (
                <span className="inline-flex items-center gap-1">
                  <WifiOff className="w-3 h-3" /> Disconnected
                </span>
              )}
              {player.connected && player.spectator && (
                <span className="inline-flex items-center gap-1">
                  <Eye className="w-3 h-3" /> Spectator
                </span>
              )}
              {extraBadge && <span>{extraBadge}</span>}
            </div>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {score !== undefined && (
          <span className="font-mono-tabular text-sm font-bold">{score}</span>
        )}
        {statusIcon === "check" && <Check className="w-4 h-4" aria-label="Done" />}
        {statusIcon === "cross" && <X className="w-4 h-4" aria-label="Missed" />}
        {canKick && onKick && (
          <button
            type="button"
            onClick={onKick}
            aria-label={`Kick ${player.nickname}`}
            title={`Kick ${player.nickname}`}
            className="min-h-[36px] min-w-[36px] rounded-lg border border-transparent hover:border-[var(--border)] text-[var(--muted)] hover:text-[var(--text)] inline-flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );
}
