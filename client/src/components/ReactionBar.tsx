import { useState } from "react";
import { motion } from "framer-motion";
import { ALLOWED_REACTIONS } from "@ctp/shared";
import { useSocket } from "../context/SocketContext";
import { useSound } from "../context/SoundContext";
import { getCommentTheme } from "../utils/defaultComments";
import { DefaultCommentIcon } from "./ReactionStageOverlay";

export function ReactionBar() {
  const { sendReaction } = useSocket();
  const { playSound } = useSound();
  const [poppingLabel, setPoppingLabel] = useState<string | null>(null);

  return (
    <div className="flex flex-wrap items-center gap-2" aria-label="Quick reactions">
      {ALLOWED_REACTIONS.map((label) => {
        const theme = getCommentTheme(label);
        const isPopping = poppingLabel === label;
        return (
          <motion.button
            key={label}
            type="button"
            whileHover={{ y: -2, scale: 1.04 }}
            whileTap={{ scale: 0.9 }}
            animate={isPopping ? { scale: [1, 1.15, 1] } : undefined}
            transition={{ type: "spring", stiffness: 420, damping: 20 }}
            onClick={() => {
              playSound(theme.sound);
              sendReaction(label);
              setPoppingLabel(label);
              window.setTimeout(() => {
                setPoppingLabel((curr) => (curr === label ? null : curr));
              }, 350);
            }}
            aria-label={`React ${label}`}
            className={`relative min-h-[36px] px-2.5 rounded-xl border bg-[var(--bg)] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${theme.pillClasses}`}
          >
            <DefaultCommentIcon label={label} className={`w-3.5 h-3.5 ${theme.iconColorClass}`} />
            <span>{label}</span>
          </motion.button>
        );
      })}
    </div>
  );
}
