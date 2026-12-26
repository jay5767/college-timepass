import { useNavigate } from "react-router-dom";
import { Gamepad2, X } from "lucide-react";
import { useSocket } from "../context/SocketContext";
import { PixelAvatarBadge } from "../auth/PixelAvatarBadge";

export function RoomInviteBanner() {
  const { roomInvites, dismissRoomInvite, room } = useSocket();
  const navigate = useNavigate();

  if (roomInvites.length === 0) return null;

  return (
    <div
      className="fixed bottom-4 right-4 z-50 flex flex-col gap-2.5 max-w-sm w-[calc(100vw-2rem)] pointer-events-none"
      aria-live="polite"
    >
      {roomInvites.map((inv) => {
        const sameRoom = room?.code === inv.roomCode;
        return (
          <div
            key={inv.inviteId}
            className="pointer-events-auto rounded-2xl border border-violet-500/45 bg-[var(--surface)]/95 backdrop-blur-md p-3.5 shadow-[0_12px_36px_rgba(139,92,246,0.28)] flex items-center justify-between gap-3"
          >
            <div className="flex items-center gap-3 min-w-0">
              <PixelAvatarBadge avatarKey={inv.fromAvatarKey} size={40} />
              <div className="min-w-0">
                <div className="text-xs font-bold text-violet-300 flex items-center gap-1.5">
                  <Gamepad2 className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{inv.fromDisplayName}</span>
                </div>
                <p className="text-xs text-[var(--text)] truncate">
                  Invited you to <span className="font-semibold">{inv.gameName}</span>
                </p>
                <p className="text-[10px] font-mono text-[var(--muted)]">
                  Room {inv.roomCode} · ID: {inv.fromPlayerId}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {!sameRoom && (
                <button
                  type="button"
                  onClick={() => {
                    dismissRoomInvite(inv.inviteId);
                    navigate(`/r/${inv.roomCode}`);
                  }}
                  className="btn fx-26 !min-h-[34px] !px-3 !py-1 !rounded-xl !text-xs"
                >
                  <span className="btn-label">Join</span>
                </button>
              )}
              <button
                type="button"
                aria-label="Dismiss invite"
                onClick={() => dismissRoomInvite(inv.inviteId)}
                className="rounded-xl border border-[var(--border)] p-1.5 text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--bg)] transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
