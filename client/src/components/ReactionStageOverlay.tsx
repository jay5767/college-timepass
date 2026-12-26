import {
  Check,
  Crown,
  Eye,
  Flame,
  Ghost,
  Laugh,
  ShieldAlert,
  ShieldCheck,
  Skull,
  Sparkles,
  ThumbsUp,
  TrendingDown,
  Trophy,
  Zap,
} from "lucide-react";
import { useSocket } from "../context/SocketContext";
import { getCommentTheme } from "../utils/defaultComments";

export function DefaultCommentIcon({
  label,
  className = "w-4 h-4",
}: {
  label: string;
  className?: string;
}) {
  switch (label) {
    case "Sus":
      return <Eye className={className} />;
    case "Agree":
      return <Check className={className} />;
    case "Same":
      return <Zap className={className} />;
    case "Not me":
      return <ShieldCheck className={className} />;
    case "Nice":
      return <ThumbsUp className={className} />;
    case "LUL":
    case "hahahha":
      return <Laugh className={className} />;
    case "Loser":
    case "looserr":
    case "stupid":
      return <Skull className={className} />;
    case "cmon bruh":
      return <ShieldAlert className={className} />;
    case "Clutch":
      return <Flame className={className} />;
    case "RIP":
      return <Ghost className={className} />;
    case "Cap":
      return <ShieldAlert className={className} />;
    case "GOAT":
      return <Crown className={className} />;
    case "Cooked":
      return <Flame className={className} />;
    case "W":
      return <Trophy className={className} />;
    case "L":
      return <TrendingDown className={className} />;
    default:
      return <Sparkles className={className} />;
  }
}

export function ReactionStageOverlay() {
  const { reactions } = useSocket();
  if (reactions.length === 0) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed bottom-20 right-3 sm:right-5 z-50 flex flex-col items-end gap-2 max-w-[260px]"
    >
      {reactions.slice(-5).map((r) => {
        const theme = getCommentTheme(r.emoji);
        return (
          <div
            key={r.id}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-xl border ${theme.stageCardClasses}`}
          >
            <span className="w-6 h-6 rounded-lg bg-[var(--bg)] border border-current/25 flex items-center justify-center shrink-0">
              <DefaultCommentIcon label={r.emoji} className="w-3.5 h-3.5" />
            </span>

            <div className="flex flex-col leading-tight pr-0.5">
              <span className="font-bold text-xs tracking-tight">{r.emoji}</span>
              <span className="text-[10px] font-medium text-[var(--muted)]">{r.nickname}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
