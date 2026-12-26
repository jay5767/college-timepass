import { ALLOWED_REACTIONS } from "@ctp/shared";
import { useSocket } from "../context/SocketContext";
import { useSound } from "../context/SoundContext";
import { getCommentTheme } from "../utils/defaultComments";
import { DefaultCommentIcon } from "./ReactionStageOverlay";

export function ReactionBar() {
  const { sendReaction } = useSocket();
  const { playSound } = useSound();

  return (
    <div className="flex flex-wrap items-center gap-2" aria-label="Quick reactions">
      {ALLOWED_REACTIONS.map((label) => {
        const theme = getCommentTheme(label);
        return (
          <button
            key={label}
            type="button"
            onClick={() => {
              playSound(theme.sound);
              sendReaction(label);
            }}
            aria-label={`React ${label}`}
            className={`relative min-h-[36px] px-2.5 rounded-xl border bg-[var(--bg)] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors active:scale-95 cursor-pointer ${theme.pillClasses}`}
          >
            <DefaultCommentIcon label={label} className={`w-3.5 h-3.5 ${theme.iconColorClass}`} />
            <span>{label}</span>
          </button>
        );
      })}
    </div>
  );
}
