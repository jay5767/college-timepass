import { getAvatarPreset, isCustomAvatarDataUrl, type AvatarMotionStyle } from "@ctp/shared";
import { AnimeAvatarFxOverlay } from "./AnimeAvatarArt";

interface PlayerAvatarProps {
  avatarId?: string | null;
  initials: string;
  size?: "xs" | "sm" | "md" | "lg";
  animated?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<PlayerAvatarProps["size"]>, string> = {
  xs: "w-6 h-6 text-[10px]",
  sm: "w-8 h-8 text-xs",
  md: "w-11 h-11 text-sm",
  lg: "w-14 h-14 text-base",
};

function getMotionCssClass(style: AvatarMotionStyle): string {
  switch (style) {
    case "pirate-rock":
    case "wind-sway":
    case "cool-tilt":
    case "cute-tilt":
    case "frost-sway":
    case "neko-nod":
    case "panda-sway":
    case "curse-lean":
      return "ctp-av-rock";
    case "flame-pulse":
    case "power-surge":
    case "blaze-stand":
    case "royal-pulse":
    case "sun-breath":
      return "ctp-av-pulse";
    case "lightning-snap":
    case "thunder-buzz":
    case "assassin-dash":
      return "ctp-av-buzz";
    case "slime-jelly":
      return "ctp-av-jelly";
    default:
      return "ctp-av-bob";
  }
}

export function PlayerAvatar({
  avatarId,
  initials,
  size = "sm",
  animated = true,
  className = "",
}: PlayerAvatarProps) {
  const isCustomPhoto = isCustomAvatarDataUrl(avatarId);
  const preset = getAvatarPreset(avatarId);
  const isInitials = !isCustomPhoto && preset.id === "initials";
  const cssMotion = animated ? getMotionCssClass(preset.motion) : "";

  return (
    <div
      style={
        isInitials
          ? undefined
          : isCustomPhoto
            ? {
                borderColor: "#38bdf8",
                boxShadow: "0 0 10px rgba(56, 189, 248, 0.4)",
              }
            : {
                backgroundColor: preset.bg,
                borderColor: `${preset.glow}cc`,
                boxShadow: animated ? `0 0 10px ${preset.glow}45` : undefined,
              }
      }
      className={`relative ${SIZE_CLASSES[size]} rounded-full border-2 flex items-center justify-center shrink-0 font-mono-tabular font-bold select-none overflow-hidden transition-transform duration-150 hover:scale-110 ${
        isInitials
          ? "border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
          : "text-white shadow-sm"
      } ${className}`}
      aria-hidden="true"
    >
      {isCustomPhoto ? (
        <img
          src={avatarId}
          alt={initials}
          decoding="async"
          className={`w-full h-full object-cover ${animated ? "ctp-av-pulse" : ""}`}
        />
      ) : isInitials ? (
        initials
      ) : (
        <>
          <img
            src={`/avatars/${preset.id}.jpg`}
            alt={preset.label}
            loading="lazy"
            decoding="async"
            className={`w-full h-full object-cover ${cssMotion}`}
          />
          {animated && <AnimeAvatarFxOverlay fx={preset.fx} glow={preset.glow} />}
        </>
      )}
    </div>
  );
}
