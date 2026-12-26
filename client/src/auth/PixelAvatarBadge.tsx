import { PlayerAvatar } from "../components/PlayerAvatar";

const PIXEL_COLORS = [
  "#ef4444", "#f97316", "#f59e0b", "#22c55e",
  "#14b8a6", "#06b6d4", "#3b82f6", "#6366f1",
  "#8b5cf6", "#ec4899", "#f43f5e", "#84cc16",
  "#0ea5e9", "#a855f7", "#eab308", "#10b981",
];

export function PixelAvatarBadge({
  avatarKey,
  size = 32,
  animated = true,
}: {
  avatarKey: string;
  size?: number;
  animated?: boolean;
}) {
  if (avatarKey.startsWith("data:image/")) {
    return (
      <img
        src={avatarKey}
        alt="Avatar"
        width={size}
        height={size}
        decoding="async"
        style={{ width: size, height: size }}
        className="rounded-xl border border-[var(--border)] object-cover shadow-sm"
      />
    );
  }
  if (!avatarKey.startsWith("pixel-")) {
    const mappedSize = size <= 26 ? "xs" : size <= 36 ? "sm" : size <= 48 ? "md" : "lg";
    return <PlayerAvatar avatarId={avatarKey} initials="ME" size={mappedSize} animated={animated} />;
  }
  const idx = Math.max(0, Number(avatarKey.replace("pixel-", "")) - 1) % PIXEL_COLORS.length;
  const color = PIXEL_COLORS[idx] ?? "#6366f1";
  return (
    <span
      style={{ width: size, height: size, backgroundColor: color }}
      className="inline-flex shrink-0 items-center justify-center rounded-xl border border-black/25 font-mono text-xs font-extrabold text-white shadow-inner"
    >
      P{idx + 1}
    </span>
  );
}
