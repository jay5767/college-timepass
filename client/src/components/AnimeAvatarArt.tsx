import { motion, type TargetAndTransition, type Transition } from "framer-motion";
import type { AvatarFxStyle, AvatarMotionStyle } from "@ctp/shared";

interface MotionSpec {
  animate: TargetAndTransition;
  transition: Transition;
}

/**
 * Distinct kinetic personality applied to each original anime portrait photo.
 */
export function getAvatarMotionSpec(style: AvatarMotionStyle): MotionSpec {
  switch (style) {
    case "pirate-rock":
      return {
        animate: { rotate: [-3.5, 3.5, -3.5], scale: [1, 1.05, 1] },
        transition: { duration: 2.6, repeat: Infinity, ease: "easeInOut" },
      };
    case "katana-poise":
      return {
        animate: { scale: [1.02, 1.09, 1.02], x: [0, 1.2, 0] },
        transition: { duration: 2.3, repeat: Infinity, ease: "easeInOut" },
      };
    case "wind-sway":
      return {
        animate: { rotate: [-2.5, 2.5, -2.5], y: [0, -1.5, 0] },
        transition: { duration: 3.1, repeat: Infinity, ease: "easeInOut" },
      };
    case "flame-pulse":
      return {
        animate: { scale: [1, 1.08, 1.02, 1.09, 1], y: [0, -1.5, 0] },
        transition: { duration: 1.5, repeat: Infinity, ease: "easeInOut" },
      };
    case "hero-bob":
      return {
        animate: { y: [0, -2.2, 0], scale: [1, 1.04, 1] },
        transition: { duration: 1.9, repeat: Infinity, ease: "easeInOut" },
      };
    case "cool-tilt":
      return {
        animate: { rotate: [0, -3, 0, 2, 0], scale: [1.02, 1.06, 1.02] },
        transition: { duration: 3.4, repeat: Infinity, ease: "easeInOut" },
      };
    case "lightning-snap":
      return {
        animate: { x: [0, -1.4, 1.4, 0], scale: [1, 1.06, 1] },
        transition: { duration: 0.55, repeat: Infinity, repeatDelay: 2.1 },
      };
    case "blossom-float":
      return {
        animate: { y: [0, -2, 0], rotate: [-2, 2, -2] },
        transition: { duration: 2.9, repeat: Infinity, ease: "easeInOut" },
      };
    case "power-surge":
      return {
        animate: { scale: [1, 1.11, 1.04, 1.12, 1], y: [0, -1, 0] },
        transition: { duration: 1.25, repeat: Infinity, ease: "easeInOut" },
      };
    case "zen-levitate":
      return {
        animate: { y: [0, -2.5, 0] },
        transition: { duration: 3.6, repeat: Infinity, ease: "easeInOut" },
      };
    case "sun-breath":
      return {
        animate: { scale: [1, 1.07, 1], rotate: [0, 1.8, 0] },
        transition: { duration: 2.4, repeat: Infinity, ease: "easeInOut" },
      };
    case "cute-tilt":
      return {
        animate: { rotate: [-4, 4, -4], y: [0, -1.5, 0] },
        transition: { duration: 2.2, repeat: Infinity, ease: "easeInOut" },
      };
    case "thunder-buzz":
      return {
        animate: { x: [0, -1.5, 1.5, -1, 1, 0], y: [0, -1, 1, 0] },
        transition: { duration: 0.45, repeat: Infinity, repeatDelay: 1.7 },
      };
    case "blaze-stand":
      return {
        animate: { scale: [1.01, 1.09, 1.01], rotate: [-1.5, 1.5, -1.5] },
        transition: { duration: 1.7, repeat: Infinity, ease: "easeInOut" },
      };
    case "flutter-glide":
      return {
        animate: { y: [0, -2.6, 0], x: [-1, 1, -1] },
        transition: { duration: 2.7, repeat: Infinity, ease: "easeInOut" },
      };
    case "infinity-float":
      return {
        animate: { y: [0, -2.4, 0], scale: [1.02, 1.07, 1.02] },
        transition: { duration: 3.2, repeat: Infinity, ease: "easeInOut" },
      };
    case "curse-lean":
      return {
        animate: { rotate: [1.5, -3.5, 1.5], scale: [1.03, 1.09, 1.03] },
        transition: { duration: 2.5, repeat: Infinity, ease: "easeInOut" },
      };
    case "smash-bounce":
      return {
        animate: { y: [0, -3, 0], scale: [1, 1.08, 0.98, 1] },
        transition: { duration: 1.35, repeat: Infinity, ease: "easeOut" },
      };
    case "frost-sway":
      return {
        animate: { rotate: [-2, 2, -2], scale: [1.02, 1.06, 1.02] },
        transition: { duration: 2.8, repeat: Infinity, ease: "easeInOut" },
      };
    case "slime-jelly":
      return {
        animate: { scaleX: [1, 1.07, 0.96, 1], scaleY: [1, 0.95, 1.06, 1] },
        transition: { duration: 1.8, repeat: Infinity, ease: "easeInOut" },
      };
    case "assassin-dash":
      return {
        animate: { x: [0, 1.8, -1.2, 0], scale: [1.02, 1.07, 1.02] },
        transition: { duration: 1.6, repeat: Infinity, repeatDelay: 1.2 },
      };
    case "neko-nod":
      return {
        animate: { rotate: [-4.5, 4.5, -4.5], scale: [1, 1.05, 1] },
        transition: { duration: 2, repeat: Infinity, ease: "easeInOut" },
      };
    case "chill-vibe":
      return {
        animate: { y: [0, 1.6, 0], rotate: [-1.2, 1.2, -1.2] },
        transition: { duration: 2.6, repeat: Infinity, ease: "easeInOut" },
      };
    case "pup-hop":
      return {
        animate: { y: [0, -2.8, 0], rotate: [-2.5, 2.5, -2.5] },
        transition: { duration: 1.3, repeat: Infinity, ease: "easeInOut" },
      };
    case "panda-sway":
      return {
        animate: { rotate: [-2.8, 2.8, -2.8], scale: [1, 1.04, 1] },
        transition: { duration: 2.7, repeat: Infinity, ease: "easeInOut" },
      };
    case "moon-hover":
      return {
        animate: { scale: [1, 1.08, 1], y: [0, -1.8, 0] },
        transition: { duration: 3.3, repeat: Infinity, ease: "easeInOut" },
      };
    case "cloud-drift":
      return {
        animate: { x: [-1.2, 1.2, -1.2], y: [0, -1.2, 0] },
        transition: { duration: 3.5, repeat: Infinity, ease: "easeInOut" },
      };
    case "chibi-jump":
      return {
        animate: { y: [0, -3.2, 0], rotate: [-3, 3, -3] },
        transition: { duration: 1.2, repeat: Infinity, ease: "easeInOut" },
      };
    case "royal-pulse":
      return {
        animate: { scale: [1, 1.09, 1] },
        transition: { duration: 2.1, repeat: Infinity, ease: "easeInOut" },
      };
  }
}

/**
 * Animated SVG/particle edge effects overlaid subtly around the original portrait.
 */
export function AnimeAvatarFxOverlay({ fx, glow }: { fx: AvatarFxStyle; glow: string }) {
  if (fx === "none") return null;

  switch (fx) {
    case "gold-gleam":
    case "royal-sparkles":
      return (
        <svg viewBox="0 0 36 36" className="pointer-events-none absolute inset-0 w-full h-full" aria-hidden="true">
          <motion.path
            d="M29 4 L29.8 6.5 L32.2 7.2 L29.8 8 L29 10.5 L28.2 8 L25.8 7.2 L28.2 6.5 Z"
            fill="#fef08a"
            animate={{ scale: [0.5, 1.25, 0.5], rotate: [0, 90, 180] }}
            transition={{ duration: 2, repeat: Infinity }}
            style={{ transformOrigin: "29px 7.2px" }}
          />
          <motion.circle cx="7" cy="29" r="1.4" fill={glow} animate={{ opacity: [0.2, 1, 0.2], scale: [0.7, 1.4, 0.7] }} transition={{ duration: 1.7, repeat: Infinity }} />
        </svg>
      );

    case "katana-slash":
      return (
        <motion.div
          className="pointer-events-none absolute inset-0"
          animate={{ x: ["-120%", "140%"] }}
          transition={{ duration: 2.2, repeat: Infinity, repeatDelay: 0.9, ease: "easeInOut" }}
          style={{
            background: "linear-gradient(120deg, transparent 35%, rgba(255,255,255,0.55) 50%, transparent 65%)",
          }}
          aria-hidden="true"
        />
      );

    case "sunglass-shine":
      return (
        <motion.div
          className="pointer-events-none absolute inset-0"
          animate={{ x: ["-110%", "130%"] }}
          transition={{ duration: 2.6, repeat: Infinity, repeatDelay: 1.4, ease: "easeInOut" }}
          style={{
            background: "linear-gradient(115deg, transparent 38%, rgba(254,240,138,0.5) 50%, transparent 62%)",
          }}
          aria-hidden="true"
        />
      );

    case "fire-embers":
    case "golden-ki":
    case "warm-sparks":
      return (
        <svg viewBox="0 0 36 36" className="pointer-events-none absolute inset-0 w-full h-full" aria-hidden="true">
          <motion.circle cx="7" cy="30" r="1.6" fill="#fde047" animate={{ y: [0, -20], opacity: [0, 1, 0] }} transition={{ duration: 1.5, repeat: Infinity }} />
          <motion.circle cx="29" cy="28" r="1.9" fill="#fb923c" animate={{ y: [0, -22], opacity: [0, 1, 0] }} transition={{ duration: 1.8, repeat: Infinity, delay: 0.5 }} />
          <motion.circle cx="18" cy="33" r="1.3" fill="#fef08a" animate={{ y: [0, -14], opacity: [0, 0.9, 0] }} transition={{ duration: 1.3, repeat: Infinity, delay: 0.9 }} />
        </svg>
      );

    case "rasen-ring":
    case "infinity-halo":
    case "cosmic-orbit":
      return (
        <svg viewBox="0 0 36 36" className="pointer-events-none absolute inset-0 w-full h-full" aria-hidden="true">
          <motion.circle
            cx="18"
            cy="18"
            r="16.5"
            stroke={glow}
            strokeWidth="1.6"
            strokeDasharray="6 4"
            fill="none"
            animate={{ rotate: [0, 360] }}
            transition={{ duration: 3.4, repeat: Infinity, ease: "linear" }}
            style={{ transformOrigin: "18px 18px" }}
          />
        </svg>
      );

    case "crimson-spiral":
    case "crimson-wave":
    case "red-mist":
      return (
        <svg viewBox="0 0 36 36" className="pointer-events-none absolute inset-0 w-full h-full" aria-hidden="true">
          <motion.circle
            cx="18"
            cy="18"
            r="16"
            stroke="#ef4444"
            strokeWidth="2"
            strokeDasharray="10 6"
            fill="none"
            animate={{ rotate: [360, 0], opacity: [0.4, 0.95, 0.4] }}
            transition={{ duration: 2.8, repeat: Infinity, ease: "linear" }}
            style={{ transformOrigin: "18px 18px" }}
          />
        </svg>
      );

    case "electric-zaps":
    case "bolt-flash":
    case "cyan-streak":
      return (
        <svg viewBox="0 0 36 36" className="pointer-events-none absolute inset-0 w-full h-full" aria-hidden="true">
          <motion.path
            d="M27 5 L24 10 L27.5 10 L24.5 15"
            stroke="#fef08a"
            strokeWidth="1.6"
            fill="none"
            strokeLinecap="round"
            animate={{ opacity: [0, 1, 0, 1, 0] }}
            transition={{ duration: 1.3, repeat: Infinity }}
          />
          <motion.path
            d="M7 22 L10 25 L7.5 27.5 L11 31"
            stroke="#38bdf8"
            strokeWidth="1.5"
            fill="none"
            strokeLinecap="round"
            animate={{ opacity: [1, 0, 1, 0] }}
            transition={{ duration: 1.1, repeat: Infinity }}
          />
        </svg>
      );

    case "sakura-petals":
    case "pink-hearts":
    case "butterfly-wing":
      return (
        <svg viewBox="0 0 36 36" className="pointer-events-none absolute inset-0 w-full h-full" aria-hidden="true">
          <motion.ellipse
            cx="8"
            cy="7"
            rx="1.8"
            ry="1"
            fill="#fbcfe8"
            animate={{ x: [0, 18], y: [0, 20], rotate: [0, 240], opacity: [0, 1, 0] }}
            transition={{ duration: 2.6, repeat: Infinity }}
          />
          <motion.ellipse
            cx="28"
            cy="10"
            rx="1.6"
            ry="0.9"
            fill="#f472b6"
            animate={{ x: [0, -14], y: [0, 18], rotate: [0, -200], opacity: [0, 0.95, 0] }}
            transition={{ duration: 2.3, repeat: Infinity, delay: 0.9 }}
          />
        </svg>
      );

    case "frost-and-fire":
      return (
        <svg viewBox="0 0 36 36" className="pointer-events-none absolute inset-0 w-full h-full" aria-hidden="true">
          <motion.circle cx="7" cy="8" r="1.7" fill="#7dd3fc" animate={{ y: [0, 18], opacity: [0, 1, 0] }} transition={{ duration: 1.8, repeat: Infinity }} />
          <motion.circle cx="29" cy="28" r="1.7" fill="#f97316" animate={{ y: [0, -18], opacity: [0, 1, 0] }} transition={{ duration: 1.7, repeat: Infinity }} />
        </svg>
      );

    case "emerald-arcs":
      return (
        <svg viewBox="0 0 36 36" className="pointer-events-none absolute inset-0 w-full h-full" aria-hidden="true">
          <motion.path d="M5 18 L8 13 L6 23" stroke="#4ade80" strokeWidth="1.6" fill="none" animate={{ opacity: [0, 1, 0] }} transition={{ duration: 0.9, repeat: Infinity }} />
          <motion.path d="M31 18 L28 13 L30 23" stroke="#4ade80" strokeWidth="1.6" fill="none" animate={{ opacity: [1, 0, 1] }} transition={{ duration: 0.9, repeat: Infinity }} />
        </svg>
      );

    case "aqua-shimmer":
    case "moon-halo":
    case "blaze-ring":
      return (
        <motion.div
          className="pointer-events-none absolute inset-0 rounded-full border-2"
          style={{ borderColor: glow }}
          animate={{ scale: [0.94, 1.06, 0.94], opacity: [0.25, 0.85, 0.25] }}
          transition={{ duration: 2.1, repeat: Infinity, ease: "easeInOut" }}
          aria-hidden="true"
        />
      );

    case "bamboo-leaf":
    case "star-twinkle":
      return (
        <svg viewBox="0 0 36 36" className="pointer-events-none absolute inset-0 w-full h-full" aria-hidden="true">
          <motion.circle cx="29" cy="8" r="1.5" fill="#fef08a" animate={{ scale: [0.5, 1.4, 0.5], opacity: [0.3, 1, 0.3] }} transition={{ duration: 1.6, repeat: Infinity }} />
          <motion.circle cx="7" cy="28" r="1.3" fill={glow} animate={{ scale: [1.3, 0.5, 1.3], opacity: [0.3, 1, 0.3] }} transition={{ duration: 1.9, repeat: Infinity }} />
        </svg>
      );
  }
}
