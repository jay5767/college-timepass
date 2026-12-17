import { AnimatePresence, motion } from "framer-motion";
import { Check, Eye, ShieldCheck, Sparkles, ThumbsUp, Zap } from "lucide-react";
import { useSocket } from "../context/SocketContext";
import { getCommentTheme, type DefaultCommentTheme } from "../utils/defaultComments";

function hashId(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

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
    default:
      return <Sparkles className={className} />;
  }
}

function BurstSparks({ theme }: { theme: DefaultCommentTheme }) {
  const particleCount = theme.effectKind === "trophy" ? 8 : 6;
  return (
    <div className="pointer-events-none absolute inset-0 overflow-visible" aria-hidden="true">
      {/* Effect-specific ring / echo */}
      {theme.effectKind === "radar" && (
        <>
          <motion.span
            initial={{ scale: 0.7, opacity: 0.85 }}
            animate={{ scale: 2.1, opacity: 0 }}
            transition={{ duration: 1.1, repeat: 1, ease: "easeOut" }}
            style={{ borderColor: theme.accentHex }}
            className="absolute -inset-1 rounded-2xl border-2"
          />
          <motion.span
            initial={{ scale: 0.7, opacity: 0.7 }}
            animate={{ scale: 2.5, opacity: 0 }}
            transition={{ duration: 1.3, delay: 0.2, ease: "easeOut" }}
            style={{ borderColor: theme.secondaryHex }}
            className="absolute -inset-1 rounded-2xl border"
          />
        </>
      )}

      {theme.effectKind === "echowave" && (
        <motion.span
          initial={{ x: 0, opacity: 0.55, scale: 1 }}
          animate={{ x: -16, y: -10, opacity: 0, scale: 1.15 }}
          transition={{ duration: 0.9, ease: "easeOut" }}
          style={{ borderColor: theme.accentHex }}
          className="absolute inset-0 rounded-2xl border-2"
        />
      )}

      {theme.effectKind === "shield" && (
        <motion.span
          initial={{ scaleX: 0.5, scaleY: 1, opacity: 0.8 }}
          animate={{ scaleX: 1.5, scaleY: 1.3, opacity: 0 }}
          transition={{ duration: 0.75, ease: "easeOut" }}
          style={{ borderColor: theme.accentHex }}
          className="absolute inset-0 rounded-2xl border-2"
        />
      )}

      {/* Radial confetti / spark particles */}
      {Array.from({ length: particleCount }).map((_, idx) => {
        const angle = (idx / particleCount) * Math.PI * 2;
        const dist = theme.effectKind === "trophy" ? 56 : 42;
        const dx = Math.cos(angle) * dist;
        const dy = Math.sin(angle) * dist - 14;
        const color = idx % 2 === 0 ? theme.accentHex : theme.secondaryHex;
        return (
          <motion.span
            key={idx}
            initial={{ x: 0, y: 0, scale: 1, opacity: 1 }}
            animate={{ x: dx, y: dy, scale: 0, opacity: 0, rotate: 180 }}
            transition={{
              duration: 0.85,
              delay: idx * 0.03,
              ease: "easeOut",
            }}
            style={{ backgroundColor: color }}
            className="absolute left-1/2 top-1/2 w-2 h-2 rounded-full -translate-x-1/2 -translate-y-1/2"
          />
        );
      })}
    </div>
  );
}

function getIconMotion(kind: DefaultCommentTheme["effectKind"]) {
  switch (kind) {
    case "radar":
      return { rotate: [0, -14, 14, -8, 8, 0], scale: [1, 1.25, 1] };
    case "checkburst":
      return { rotate: [0, 360], scale: [0.6, 1.35, 1] };
    case "echowave":
      return { scale: [1, 1.4, 0.9, 1.25, 1], y: [0, -4, 0] };
    case "shield":
      return { rotate: [-12, 12, -6, 0], scale: [1, 1.2, 1] };
    case "starburst":
      return { rotate: [0, -22, 18, 0], y: [0, -5, 0], scale: [1, 1.3, 1] };
    case "trophy":
      return { rotate: [0, -15, 15, -10, 10, 0], scale: [0.8, 1.4, 1.1] };
  }
}

export function ReactionStageOverlay() {
  const { reactions } = useSocket();

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-50 overflow-hidden"
    >
      <AnimatePresence>
        {reactions.map((r) => {
          const theme = getCommentTheme(r.emoji);
          const seed = hashId(r.id);
          const rightPct = 3 + (seed % 22); // Float up right-side lane without covering center cards
          const swayX = ((seed % 3) - 1) * 18;
          const tilt = ((seed % 5) - 2) * 2;

          return (
            <motion.div
              key={r.id}
              style={{ right: `${rightPct}%`, bottom: "84px" }}
              initial={{ opacity: 0, y: 24, x: 0, scale: 0.45, rotate: tilt }}
              animate={{
                opacity: [0, 1, 1, 0],
                y: [24, -40, -150, -240],
                x: [0, swayX, -swayX * 0.6, swayX * 0.4],
                scale: [0.45, 1.12, 1, 0.92],
                rotate: [tilt, 0, -tilt * 0.5, 0],
              }}
              exit={{ opacity: 0, scale: 0.7 }}
              transition={{
                duration: 2.8,
                times: [0, 0.14, 0.75, 1],
                ease: "easeOut",
              }}
              className={`fixed flex items-center gap-2.5 px-4 py-2 rounded-2xl border-2 backdrop-blur-md ${theme.stageCardClasses}`}
            >
              <BurstSparks theme={theme} />

              <motion.span
                animate={getIconMotion(theme.effectKind)}
                transition={{ duration: 0.75, ease: "easeOut" }}
                className="w-7 h-7 rounded-xl bg-[var(--bg)]/85 border border-current/25 flex items-center justify-center shrink-0"
              >
                <DefaultCommentIcon label={r.emoji} className="w-4 h-4" />
              </motion.span>

              <div className="flex flex-col leading-tight pr-1">
                <span className="font-bold text-sm tracking-tight">{r.emoji}</span>
                <span className="text-[11px] font-medium text-[var(--muted)]">{r.nickname}</span>
              </div>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
