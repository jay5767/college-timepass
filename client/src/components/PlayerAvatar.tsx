import { motion } from "framer-motion";
import { getAvatarPreset } from "@ctp/shared";

interface PlayerAvatarProps {
  avatarId?: string | null;
  initials: string;
  size?: "xs" | "sm" | "md" | "lg";
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<PlayerAvatarProps["size"]>, string> = {
  xs: "w-6 h-6 text-[10px]",
  sm: "w-8 h-8 text-xs",
  md: "w-11 h-11 text-sm",
  lg: "w-14 h-14 text-base",
};

function AvatarGlyph({ id, accent }: { id: string; accent: string }) {
  switch (id) {
    case "fox":
      return (
        <motion.svg
          viewBox="0 0 36 36"
          className="w-[82%] h-[82%]"
          animate={{ y: [0, -1, 0] }}
          transition={{ duration: 2.2, repeat: Infinity, ease: "easeInOut" }}
          aria-hidden="true"
        >
          <motion.polygon
            points="7,8 14,15 7,20"
            fill={accent}
            animate={{ rotate: [0, -5, 0] }}
            transition={{ duration: 2.4, repeat: Infinity, ease: "easeInOut" }}
          />
          <motion.polygon
            points="29,8 22,15 29,20"
            fill={accent}
            animate={{ rotate: [0, 5, 0] }}
            transition={{ duration: 2.4, repeat: Infinity, ease: "easeInOut" }}
          />
          <circle cx="18" cy="20" r="9.5" fill={accent} />
          <polygon points="10,21 18,30 26,21" fill="#ffffff" opacity="0.92" />
          <circle cx="14.5" cy="18.5" r="1.5" fill="#18181b" />
          <circle cx="21.5" cy="18.5" r="1.5" fill="#18181b" />
          <circle cx="18" cy="24" r="1.6" fill="#18181b" />
        </motion.svg>
      );
    case "cat":
      return (
        <motion.svg
          viewBox="0 0 36 36"
          className="w-[82%] h-[82%]"
          animate={{ rotate: [-2, 2, -2] }}
          transition={{ duration: 2.6, repeat: Infinity, ease: "easeInOut" }}
          aria-hidden="true"
        >
          <polygon points="8,8 14,14 9,18" fill={accent} />
          <polygon points="28,8 22,14 27,18" fill={accent} />
          <circle cx="18" cy="20" r="9.5" fill={accent} />
          <motion.g
            animate={{ scaleY: [1, 1, 0.15, 1, 1] }}
            transition={{ duration: 3.4, times: [0, 0.45, 0.5, 0.55, 1], repeat: Infinity }}
          >
            <circle cx="14.5" cy="19" r="1.5" fill="#18181b" />
            <circle cx="21.5" cy="19" r="1.5" fill="#18181b" />
          </motion.g>
          <path d="M16 23 L18 24.5 L20 23" stroke="#18181b" strokeWidth="1.4" fill="none" strokeLinecap="round" />
          <line x1="8" y1="21" x2="12" y2="21.5" stroke="#18181b" strokeWidth="1.2" opacity="0.7" />
          <line x1="28" y1="21" x2="24" y2="21.5" stroke="#18181b" strokeWidth="1.2" opacity="0.7" />
        </motion.svg>
      );
    case "panda":
      return (
        <motion.svg
          viewBox="0 0 36 36"
          className="w-[82%] h-[82%]"
          animate={{ y: [0, -1.2, 0] }}
          transition={{ duration: 2.4, repeat: Infinity, ease: "easeInOut" }}
          aria-hidden="true"
        >
          <circle cx="10.5" cy="11.5" r="3.5" fill="#18181b" />
          <circle cx="25.5" cy="11.5" r="3.5" fill="#18181b" />
          <circle cx="18" cy="20" r="9.5" fill="#ffffff" />
          <ellipse cx="14" cy="19" rx="2.6" ry="3" transform="rotate(-15 14 19)" fill="#18181b" />
          <ellipse cx="22" cy="19" rx="2.6" ry="3" transform="rotate(15 22 19)" fill="#18181b" />
          <motion.g
            animate={{ opacity: [1, 1, 0.2, 1, 1] }}
            transition={{ duration: 3.6, times: [0, 0.45, 0.5, 0.55, 1], repeat: Infinity }}
          >
            <circle cx="14.2" cy="18.8" r="1" fill="#ffffff" />
            <circle cx="21.8" cy="18.8" r="1" fill="#ffffff" />
          </motion.g>
          <ellipse cx="18" cy="23.2" rx="2" ry="1.3" fill="#18181b" />
        </motion.svg>
      );
    case "owl":
      return (
        <motion.svg
          viewBox="0 0 36 36"
          className="w-[82%] h-[82%]"
          animate={{ rotate: [-3, 3, -3] }}
          transition={{ duration: 3.2, repeat: Infinity, ease: "easeInOut" }}
          aria-hidden="true"
        >
          <path d="M9 11 L13 14 L23 14 L27 11 L26 24 C26 28 10 28 10 24 Z" fill={accent} />
          <circle cx="14" cy="18.5" r="3.5" fill="#ffffff" />
          <circle cx="22" cy="18.5" r="3.5" fill="#ffffff" />
          <motion.g
            animate={{ scaleY: [1, 1, 0.1, 1, 1] }}
            transition={{ duration: 3, times: [0, 0.42, 0.48, 0.54, 1], repeat: Infinity }}
          >
            <circle cx="14" cy="18.5" r="1.5" fill="#18181b" />
            <circle cx="22" cy="18.5" r="1.5" fill="#18181b" />
          </motion.g>
          <polygon points="16.5,21.5 19.5,21.5 18,24.5" fill="#f59e0b" />
        </motion.svg>
      );
    case "alien":
      return (
        <motion.svg
          viewBox="0 0 36 36"
          className="w-[82%] h-[82%]"
          animate={{ y: [0, -1.6, 0], scale: [1, 1.04, 1] }}
          transition={{ duration: 2.3, repeat: Infinity, ease: "easeInOut" }}
          aria-hidden="true"
        >
          <path d="M18 7 C25 7 27 14 25 22 C23.5 27 20.5 30 18 30 C15.5 30 12.5 27 11 22 C9 14 11 7 18 7 Z" fill={accent} />
          <ellipse cx="14" cy="18.5" rx="2.6" ry="3.8" transform="rotate(-20 14 18.5)" fill="#18181b" />
          <ellipse cx="22" cy="18.5" rx="2.6" ry="3.8" transform="rotate(20 22 18.5)" fill="#18181b" />
          <motion.g
            animate={{ opacity: [0.5, 1, 0.5] }}
            transition={{ duration: 1.5, repeat: Infinity }}
          >
            <circle cx="14.5" cy="17.3" r="0.9" fill="#ffffff" />
            <circle cx="21.5" cy="17.3" r="0.9" fill="#ffffff" />
          </motion.g>
        </motion.svg>
      );
    case "robot":
      return (
        <svg viewBox="0 0 36 36" className="w-[82%] h-[82%]" aria-hidden="true">
          <line x1="18" y1="6" x2="18" y2="11" stroke={accent} strokeWidth="2" strokeLinecap="round" />
          <motion.circle
            cx="18"
            cy="6"
            r="2.2"
            fill="#38bdf8"
            animate={{ opacity: [0.4, 1, 0.4], scale: [0.9, 1.25, 0.9] }}
            transition={{ duration: 1.3, repeat: Infinity }}
          />
          <rect x="8.5" y="11" width="19" height="16" rx="5" fill={accent} />
          <rect x="11.5" y="15.5" width="13" height="5" rx="2.5" fill="#18181b" />
          <motion.g
            animate={{ x: [-1.2, 1.2, -1.2] }}
            transition={{ duration: 1.8, repeat: Infinity, ease: "easeInOut" }}
          >
            <circle cx="14.5" cy="18" r="1.4" fill="#38bdf8" />
            <circle cx="21.5" cy="18" r="1.4" fill="#38bdf8" />
          </motion.g>
          <line x1="14" y1="23.5" x2="22" y2="23.5" stroke="#18181b" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      );
    case "ghost":
      return (
        <motion.svg
          viewBox="0 0 36 36"
          className="w-[82%] h-[82%]"
          animate={{ y: [0, -2.2, 0] }}
          transition={{ duration: 2, repeat: Infinity, ease: "easeInOut" }}
          aria-hidden="true"
        >
          <path
            d="M9 28 L9 17 C9 11 13 7.5 18 7.5 C23 7.5 27 11 27 17 L27 28 L23.5 25 L20 28 L16 25 L12.5 28 Z"
            fill={accent}
          />
          <circle cx="14.8" cy="16.5" r="1.8" fill="#18181b" />
          <circle cx="21.2" cy="16.5" r="1.8" fill="#18181b" />
          <motion.ellipse
            cx="18"
            cy="21"
            rx="2"
            ry="1.6"
            fill="#18181b"
            animate={{ scaleY: [0.85, 1.2, 0.85] }}
            transition={{ duration: 1.8, repeat: Infinity }}
          />
        </motion.svg>
      );
    case "ninja":
      return (
        <svg viewBox="0 0 36 36" className="w-[82%] h-[82%]" aria-hidden="true">
          <circle cx="18" cy="18.5" r="10.5" fill="#18181b" />
          <rect x="8.5" y="14.5" width="19" height="6.5" rx="3" fill={accent} />
          <motion.g
            animate={{ scaleX: [1, 1.1, 1] }}
            transition={{ duration: 2.2, repeat: Infinity }}
          >
            <circle cx="14.2" cy="17.8" r="1.6" fill="#18181b" />
            <circle cx="21.8" cy="17.8" r="1.6" fill="#18181b" />
          </motion.g>
          <motion.path
            d="M27 14 L32 11 M27 16.5 L32.5 16"
            stroke={accent}
            strokeWidth="2"
            strokeLinecap="round"
            animate={{ rotate: [-6, 8, -6] }}
            transition={{ duration: 1.5, repeat: Infinity, ease: "easeInOut" }}
          />
        </svg>
      );
    case "astro":
      return (
        <motion.svg
          viewBox="0 0 36 36"
          className="w-[82%] h-[82%]"
          animate={{ y: [0, -1.6, 0], rotate: [-2, 2, -2] }}
          transition={{ duration: 2.8, repeat: Infinity, ease: "easeInOut" }}
          aria-hidden="true"
        >
          <circle cx="18" cy="18" r="10.5" fill="#ffffff" />
          <rect x="10.5" y="12.5" width="15" height="10" rx="5" fill="#0f172a" />
          <motion.path
            d="M13 15.5 C15 14 19 14 21 15"
            stroke="#60a5fa"
            strokeWidth="1.8"
            strokeLinecap="round"
            fill="none"
            animate={{ opacity: [0.45, 1, 0.45] }}
            transition={{ duration: 2, repeat: Infinity }}
          />
          <circle cx="21.5" cy="18.5" r="1.2" fill="#93c5fd" />
        </motion.svg>
      );
    case "crown":
      return (
        <motion.svg
          viewBox="0 0 36 36"
          className="w-[82%] h-[82%]"
          animate={{ y: [0, -1.4, 0], scale: [1, 1.05, 1] }}
          transition={{ duration: 2.2, repeat: Infinity, ease: "easeInOut" }}
          aria-hidden="true"
        >
          <path
            d="M7 25 L9 12 L14.5 18 L18 10 L21.5 18 L27 12 L29 25 Z"
            fill={accent}
            stroke="#ffffff"
            strokeWidth="1"
            strokeLinejoin="round"
          />
          <motion.circle
            cx="18"
            cy="19.5"
            r="1.8"
            fill="#ef4444"
            animate={{ opacity: [0.6, 1, 0.6] }}
            transition={{ duration: 1.4, repeat: Infinity }}
          />
          <rect x="8" y="25" width="20" height="3.2" rx="1.5" fill={accent} />
        </motion.svg>
      );
    case "bolt":
      return (
        <motion.svg
          viewBox="0 0 36 36"
          className="w-[82%] h-[82%]"
          animate={{ scale: [1, 1.12, 1], rotate: [0, -4, 3, 0] }}
          transition={{ duration: 1.6, repeat: Infinity, ease: "easeInOut" }}
          aria-hidden="true"
        >
          <polygon
            points="20,6 10,20 17,20 15,30 26,16 19,16"
            fill={accent}
            stroke="#ffffff"
            strokeWidth="1"
            strokeLinejoin="round"
          />
        </motion.svg>
      );
    case "dragon":
      return (
        <motion.svg
          viewBox="0 0 36 36"
          className="w-[82%] h-[82%]"
          animate={{ y: [0, -1.2, 0] }}
          transition={{ duration: 2, repeat: Infinity }}
          aria-hidden="true"
        >
          <polygon points="9,13 13,6 16,12" fill="#facc15" />
          <polygon points="27,13 23,6 20,12" fill="#facc15" />
          <rect x="9" y="11" width="18" height="16" rx="7" fill={accent} />
          <circle cx="14" cy="18" r="1.6" fill="#18181b" />
          <circle cx="22" cy="18" r="1.6" fill="#18181b" />
          <motion.path
            d="M15 24 L18 22 L21 24"
            stroke="#ef4444"
            strokeWidth="2"
            fill="none"
            strokeLinecap="round"
            animate={{ opacity: [0.4, 1, 0.4] }}
            transition={{ duration: 1.2, repeat: Infinity }}
          />
        </motion.svg>
      );
    case "unicorn":
      return (
        <motion.svg
          viewBox="0 0 36 36"
          className="w-[82%] h-[82%]"
          animate={{ rotate: [-2, 2, -2] }}
          transition={{ duration: 2.5, repeat: Infinity, ease: "easeInOut" }}
          aria-hidden="true"
        >
          <motion.polygon
            points="18,4 15,13 21,13"
            fill="#facc15"
            animate={{ opacity: [0.75, 1, 0.75], scale: [1, 1.08, 1] }}
            transition={{ duration: 1.4, repeat: Infinity }}
          />
          <circle cx="18" cy="20" r="9" fill="#ffffff" />
          <circle cx="14.5" cy="19" r="1.5" fill="#18181b" />
          <circle cx="21.5" cy="19" r="1.5" fill="#18181b" />
          <ellipse cx="18" cy="23.5" rx="4" ry="2.2" fill={accent} />
        </motion.svg>
      );
    case "frog":
      return (
        <motion.svg
          viewBox="0 0 36 36"
          className="w-[82%] h-[82%]"
          animate={{ y: [0, -1.8, 0] }}
          transition={{ duration: 1.9, repeat: Infinity, ease: "easeInOut" }}
          aria-hidden="true"
        >
          <circle cx="12.5" cy="12" r="4" fill={accent} />
          <circle cx="23.5" cy="12" r="4" fill={accent} />
          <ellipse cx="18" cy="21" rx="10" ry="7.5" fill={accent} />
          <motion.g
            animate={{ scaleY: [1, 1, 0.15, 1, 1] }}
            transition={{ duration: 2.8, times: [0, 0.4, 0.45, 0.5, 1], repeat: Infinity }}
          >
            <circle cx="12.5" cy="12" r="1.8" fill="#18181b" />
            <circle cx="23.5" cy="12" r="1.8" fill="#18181b" />
          </motion.g>
          <path d="M13 22 C16 25 20 25 23 22" stroke="#18181b" strokeWidth="1.6" fill="none" strokeLinecap="round" />
        </motion.svg>
      );
    case "bear":
      return (
        <motion.svg
          viewBox="0 0 36 36"
          className="w-[82%] h-[82%]"
          animate={{ y: [0, -1, 0] }}
          transition={{ duration: 2.5, repeat: Infinity, ease: "easeInOut" }}
          aria-hidden="true"
        >
          <circle cx="10.5" cy="11.5" r="3.6" fill={accent} />
          <circle cx="25.5" cy="11.5" r="3.6" fill={accent} />
          <circle cx="18" cy="20" r="9.5" fill={accent} />
          <ellipse cx="18" cy="22.5" rx="4.2" ry="3.2" fill="#ffffff" opacity="0.9" />
          <circle cx="14.5" cy="18" r="1.5" fill="#18181b" />
          <circle cx="21.5" cy="18" r="1.5" fill="#18181b" />
          <ellipse cx="18" cy="21.6" rx="1.8" ry="1.2" fill="#18181b" />
        </motion.svg>
      );
    case "wolf":
      return (
        <svg viewBox="0 0 36 36" className="w-[82%] h-[82%]" aria-hidden="true">
          <polygon points="8,7 14,13 9,18" fill={accent} />
          <polygon points="28,7 22,13 27,18" fill={accent} />
          <polygon points="9,16 27,16 18,30" fill={accent} />
          <motion.g
            animate={{ opacity: [0.65, 1, 0.65] }}
            transition={{ duration: 1.6, repeat: Infinity }}
          >
            <polygon points="12.5,18 16,19.5 13,20.5" fill="#38bdf8" />
            <polygon points="23.5,18 20,19.5 23,20.5" fill="#38bdf8" />
          </motion.g>
          <circle cx="18" cy="25.5" r="1.4" fill="#18181b" />
        </svg>
      );
    case "devil":
      return (
        <motion.svg
          viewBox="0 0 36 36"
          className="w-[82%] h-[82%]"
          animate={{ rotate: [-2, 2, -2] }}
          transition={{ duration: 2.1, repeat: Infinity, ease: "easeInOut" }}
          aria-hidden="true"
        >
          <path d="M10 13 C7 8 11 6 14 11" fill="#facc15" />
          <path d="M26 13 C29 8 25 6 22 11" fill="#facc15" />
          <circle cx="18" cy="20" r="9.2" fill={accent} />
          <circle cx="14.5" cy="18.5" r="1.6" fill="#18181b" />
          <circle cx="21.5" cy="18.5" r="1.6" fill="#18181b" />
          <path d="M13.5 23 C16 25.5 20 25.5 22.5 23" stroke="#18181b" strokeWidth="1.6" fill="none" strokeLinecap="round" />
        </motion.svg>
      );
    case "angel":
      return (
        <svg viewBox="0 0 36 36" className="w-[82%] h-[82%]" aria-hidden="true">
          <motion.ellipse
            cx="18"
            cy="8"
            rx="7"
            ry="2.2"
            fill="none"
            stroke="#facc15"
            strokeWidth="2"
            animate={{ y: [0, -1.5, 0], opacity: [0.8, 1, 0.8] }}
            transition={{ duration: 2, repeat: Infinity, ease: "easeInOut" }}
          />
          <circle cx="18" cy="20.5" r="9" fill={accent} />
          <circle cx="14.5" cy="19.5" r="1.5" fill="#18181b" />
          <circle cx="21.5" cy="19.5" r="1.5" fill="#18181b" />
          <path d="M15 23.5 Q18 25.5 21 23.5" stroke="#18181b" strokeWidth="1.5" fill="none" strokeLinecap="round" />
        </svg>
      );
    case "wizard":
      return (
        <svg viewBox="0 0 36 36" className="w-[82%] h-[82%]" aria-hidden="true">
          <polygon points="18,4 9,19 27,19" fill={accent} />
          <ellipse cx="18" cy="19" rx="12" ry="2.6" fill={accent} />
          <motion.circle
            cx="18"
            cy="12"
            r="1.8"
            fill="#facc15"
            animate={{ scale: [0.85, 1.35, 0.85], opacity: [0.6, 1, 0.6] }}
            transition={{ duration: 1.5, repeat: Infinity }}
          />
          <path d="M12 21 C12 28 24 28 24 21 Z" fill="#ffffff" opacity="0.9" />
          <circle cx="15.5" cy="22.5" r="1.2" fill="#18181b" />
          <circle cx="20.5" cy="22.5" r="1.2" fill="#18181b" />
        </svg>
      );
    case "pirate":
      return (
        <motion.svg
          viewBox="0 0 36 36"
          className="w-[82%] h-[82%]"
          animate={{ rotate: [-2, 2, -2] }}
          transition={{ duration: 2.7, repeat: Infinity, ease: "easeInOut" }}
          aria-hidden="true"
        >
          <path d="M8 15 C8 9 28 9 28 15 Z" fill="#18181b" />
          <circle cx="18" cy="20.5" r="8.5" fill={accent} />
          <line x1="11" y1="17" x2="25" y2="19" stroke="#18181b" strokeWidth="1.8" />
          <circle cx="14.5" cy="18.2" r="2.2" fill="#18181b" />
          <circle cx="21.5" cy="18.5" r="1.4" fill="#18181b" />
          <path d="M14.5 24 Q18 22.5 21.5 24" stroke="#18181b" strokeWidth="1.5" fill="none" strokeLinecap="round" />
        </motion.svg>
      );
    case "phoenix":
      return (
        <motion.svg
          viewBox="0 0 36 36"
          className="w-[82%] h-[82%]"
          animate={{ scale: [1, 1.07, 1], y: [0, -1, 0] }}
          transition={{ duration: 1.5, repeat: Infinity, ease: "easeInOut" }}
          aria-hidden="true"
        >
          <path
            d="M18 5 C22 10 26 14 25 22 C24 27 21 30 18 30 C15 30 12 27 11 22 C10 14 14 10 18 5 Z"
            fill="#f97316"
          />
          <path
            d="M18 11 C21 15 22 19 21 24 C20 27 19 28 18 28 C17 28 16 27 15 24 C14 19 15 15 18 11 Z"
            fill="#facc15"
          />
          <circle cx="15.5" cy="19" r="1.3" fill="#18181b" />
          <circle cx="20.5" cy="19" r="1.3" fill="#18181b" />
        </motion.svg>
      );
    case "koala":
      return (
        <motion.svg
          viewBox="0 0 36 36"
          className="w-[82%] h-[82%]"
          animate={{ y: [0, -1, 0] }}
          transition={{ duration: 2.8, repeat: Infinity, ease: "easeInOut" }}
          aria-hidden="true"
        >
          <circle cx="9.5" cy="16" r="4.5" fill={accent} />
          <circle cx="26.5" cy="16" r="4.5" fill={accent} />
          <circle cx="18" cy="19" r="8.5" fill={accent} />
          <ellipse cx="18" cy="21" rx="2.3" ry="3.2" fill="#18181b" />
          <circle cx="13.8" cy="17.8" r="1.3" fill="#18181b" />
          <circle cx="22.2" cy="17.8" r="1.3" fill="#18181b" />
        </motion.svg>
      );
    case "octopus":
      return (
        <motion.svg
          viewBox="0 0 36 36"
          className="w-[82%] h-[82%]"
          animate={{ y: [0, -1.6, 0] }}
          transition={{ duration: 2, repeat: Infinity, ease: "easeInOut" }}
          aria-hidden="true"
        >
          <circle cx="18" cy="15.5" r="8.5" fill={accent} />
          <circle cx="14.8" cy="15.5" r="1.5" fill="#18181b" />
          <circle cx="21.2" cy="15.5" r="1.5" fill="#18181b" />
          <motion.path
            d="M10 23 Q12 28 14 23 Q16 28 18 23 Q20 28 22 23 Q24 28 26 23"
            stroke={accent}
            strokeWidth="2.6"
            fill="none"
            strokeLinecap="round"
            animate={{ y: [0, 1.2, 0] }}
            transition={{ duration: 1.4, repeat: Infinity }}
          />
        </motion.svg>
      );
    default:
      return null;
  }
}

export function PlayerAvatar({
  avatarId,
  initials,
  size = "sm",
  className = "",
}: PlayerAvatarProps) {
  const preset = getAvatarPreset(avatarId);
  const isInitials = preset.id === "initials";

  return (
    <motion.div
      whileHover={{ scale: 1.08 }}
      transition={{ duration: 0.15 }}
      style={
        isInitials
          ? undefined
          : {
              backgroundColor: preset.bg,
              borderColor: "rgba(255,255,255,0.22)",
            }
      }
      className={`${SIZE_CLASSES[size]} rounded-full border flex items-center justify-center shrink-0 font-mono-tabular font-bold select-none overflow-hidden ${
        isInitials
          ? "border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
          : "text-white shadow-sm"
      } ${className}`}
      aria-hidden="true"
    >
      {isInitials ? initials : <AvatarGlyph id={preset.id} accent={preset.accent} />}
    </motion.div>
  );
}
