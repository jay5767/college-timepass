import { motion } from "framer-motion";
import { getAvatarPreset, isCustomAvatarDataUrl } from "@ctp/shared";
import { AnimeAvatarArt } from "./AnimeAvatarArt";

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

export function PlayerAvatar({
  avatarId,
  initials,
  size = "sm",
  className = "",
}: PlayerAvatarProps) {
  const isCustomPhoto = isCustomAvatarDataUrl(avatarId);
  const preset = getAvatarPreset(avatarId);
  const isInitials = !isCustomPhoto && preset.id === "initials";

  return (
    <motion.div
      whileHover={{ scale: 1.09 }}
      transition={{ duration: 0.16 }}
      style={
        isInitials
          ? undefined
          : isCustomPhoto
            ? {
                borderColor: "#38bdf8",
                boxShadow: "0 0 10px rgba(56, 189, 248, 0.45)",
              }
            : {
                background: `radial-gradient(circle at 30% 25%, ${preset.glow}55, ${preset.bg} 78%)`,
                borderColor: `${preset.glow}cc`,
                boxShadow: `0 0 10px ${preset.glow}40`,
              }
      }
      className={`relative ${SIZE_CLASSES[size]} rounded-full border-2 flex items-center justify-center shrink-0 font-mono-tabular font-bold select-none overflow-hidden ${
        isInitials
          ? "border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
          : "text-white shadow-sm"
      } ${className}`}
      aria-hidden="true"
    >
      {isCustomPhoto ? (
        <>
          <img
            src={avatarId}
            alt={initials}
            className="w-full h-full object-cover"
          />
          <motion.span
            className="pointer-events-none absolute inset-0 rounded-full border border-white/50"
            animate={{ opacity: [0.2, 0.7, 0.2] }}
            transition={{ duration: 2.4, repeat: Infinity, ease: "easeInOut" }}
          />
        </>
      ) : isInitials ? (
        initials
      ) : (
        <AnimeAvatarArt id={preset.id} />
      )}
    </motion.div>
  );
}
