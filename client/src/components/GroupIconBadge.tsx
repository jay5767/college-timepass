import {
  Compass,
  Crown,
  Flame,
  Ghost,
  Shield,
  Sparkles,
  Swords,
  Trophy,
} from "lucide-react";

export const GROUP_ICON_OPTIONS = [
  { key: "shield", label: "Vanguard", Icon: Shield, grad: "from-violet-600/40 to-indigo-700/40" },
  { key: "swords", label: "Arena", Icon: Swords, grad: "from-fuchsia-600/40 to-violet-700/40" },
  { key: "crown", label: "Royals", Icon: Crown, grad: "from-amber-500/35 to-violet-700/40" },
  { key: "flame", label: "Inferno", Icon: Flame, grad: "from-rose-500/35 to-purple-700/40" },
  { key: "sparkles", label: "Arcane", Icon: Sparkles, grad: "from-cyan-500/35 to-violet-700/40" },
  { key: "ghost", label: "Phantom", Icon: Ghost, grad: "from-indigo-500/35 to-purple-800/40" },
  { key: "compass", label: "Rangers", Icon: Compass, grad: "from-emerald-500/35 to-indigo-700/40" },
  { key: "trophy", label: "Champions", Icon: Trophy, grad: "from-amber-400/35 to-fuchsia-700/40" },
] as const;

export function GroupIconBadge({
  iconKey,
  size = "md",
}: {
  iconKey: string;
  size?: "sm" | "md" | "lg";
}) {
  const found =
    GROUP_ICON_OPTIONS.find((o) => o.key === iconKey) ?? GROUP_ICON_OPTIONS[0];
  const Icon = found.Icon;
  const dims =
    size === "sm"
      ? "w-10 h-10 rounded-xl"
      : size === "lg"
        ? "w-16 h-16 rounded-2xl"
        : "w-12 h-12 rounded-xl";
  const iconSize = size === "sm" ? "w-5 h-5" : size === "lg" ? "w-8 h-8" : "w-6 h-6";

  return (
    <div
      className={`${dims} shrink-0 border border-violet-400/45 bg-gradient-to-br ${found.grad} flex items-center justify-center shadow-[0_0_20px_rgba(139,92,246,0.32)]`}
    >
      <Icon className={`${iconSize} text-violet-100 drop-shadow-[0_0_8px_rgba(167,139,250,0.8)]`} />
    </div>
  );
}
