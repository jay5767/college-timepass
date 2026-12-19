import { motion } from "framer-motion";
import type { ReactNode } from "react";

interface BaseFaceProps {
  skin?: string;
  skinShade?: string;
  collarColor?: string;
  mouth?: "grin" | "smirk" | "calm" | "cute" | "bite" | "cat" | "frown";
  eyeColor?: string;
  eyeStyle?: "sharp" | "round" | "wink" | "half" | "scarLeft" | "shut" | "hetero";
  blush?: string;
  children?: ReactNode;
}

function AnimeFace({
  skin = "#fde2c4",
  skinShade = "#f3c196",
  collarColor = "#1f2937",
  mouth = "grin",
  eyeColor = "#111827",
  eyeStyle = "sharp",
  blush,
}: BaseFaceProps) {
  return (
    <g>
      {/* Shoulders / Collar */}
      <path d="M5 36 Q18 28.5 31 36 Z" fill={collarColor} />
      <rect x="15.2" y="25.5" width="5.6" height="5" rx="2" fill={skinShade} />

      {/* Ears */}
      <ellipse cx="9.2" cy="19.5" rx="1.7" ry="2.7" fill={skinShade} />
      <ellipse cx="26.8" cy="19.5" rx="1.7" ry="2.7" fill={skinShade} />

      {/* Anime jawline & face */}
      <path
        d="M10 14.5 C10 9.5 26 9.5 26 14.5 L25.6 21 C25.2 24.8 21 27.6 18 27.8 C15 27.6 10.8 24.8 10.4 21 Z"
        fill={skin}
      />

      {/* Optional blush */}
      {blush && (
        <>
          <ellipse cx="12.6" cy="21.4" rx="1.8" ry="0.9" fill={blush} opacity="0.55" />
          <ellipse cx="23.4" cy="21.4" rx="1.8" ry="0.9" fill={blush} opacity="0.55" />
        </>
      )}

      {/* Eyes */}
      {eyeStyle === "shut" ? (
        <>
          <path d="M12.2 18.8 Q14 17.5 15.8 18.8" stroke="#18181b" strokeWidth="1.3" fill="none" strokeLinecap="round" />
          <path d="M20.2 18.8 Q22 17.5 23.8 18.8" stroke="#18181b" strokeWidth="1.3" fill="none" strokeLinecap="round" />
        </>
      ) : eyeStyle === "wink" ? (
        <>
          <ellipse cx="14" cy="18.6" rx="1.6" ry="1.9" fill="#ffffff" />
          <circle cx="14.1" cy="18.7" r="1.2" fill={eyeColor} />
          <circle cx="14.5" cy="18" r="0.45" fill="#ffffff" />
          <path d="M20.2 18.6 Q22 17.1 23.8 18.6" stroke="#18181b" strokeWidth="1.4" fill="none" strokeLinecap="round" />
        </>
      ) : (
        <>
          <path d="M11.6 16.5 L15.8 17.2" stroke="#18181b" strokeWidth="1.15" strokeLinecap="round" />
          <path d="M24.4 16.5 L20.2 17.2" stroke="#18181b" strokeWidth="1.15" strokeLinecap="round" />
          <ellipse
            cx="13.9"
            cy="18.7"
            rx={eyeStyle === "round" ? 1.85 : 1.65}
            ry={eyeStyle === "round" ? 2.1 : 1.65}
            fill="#ffffff"
          />
          <circle
            cx="14"
            cy="18.8"
            r={eyeStyle === "round" ? 1.3 : 1.15}
            fill={eyeStyle === "hetero" ? "#6b7280" : eyeColor}
          />
          <circle cx="14.4" cy="18.1" r="0.48" fill="#ffffff" />

          {eyeStyle === "scarLeft" ? (
            <>
              <path d="M20.2 18.9 L23.8 18.9" stroke="#18181b" strokeWidth="1.2" strokeLinecap="round" />
              <line x1="20.6" y1="15.4" x2="23.4" y2="21.4" stroke="#991b1b" strokeWidth="1.05" strokeLinecap="round" />
            </>
          ) : (
            <>
              <ellipse
                cx="22.1"
                cy="18.7"
                rx={eyeStyle === "round" ? 1.85 : 1.65}
                ry={eyeStyle === "round" ? 2.1 : 1.65}
                fill="#ffffff"
              />
              <circle
                cx="22"
                cy="18.8"
                r={eyeStyle === "round" ? 1.3 : 1.15}
                fill={eyeStyle === "hetero" ? "#0284c7" : eyeColor}
              />
              <circle cx="22.4" cy="18.1" r="0.48" fill="#ffffff" />
            </>
          )}
        </>
      )}

      {/* Subtle anime nose shadow */}
      <path d="M17.8 20.6 L17.3 22 L18.3 22.1" stroke={skinShade} strokeWidth="0.9" fill="none" strokeLinecap="round" />

      {/* Mouth */}
      {mouth === "grin" && (
        <path d="M14.7 23.8 Q18 26.2 21.3 23.8 Z" fill="#ffffff" stroke="#18181b" strokeWidth="0.8" />
      )}
      {mouth === "smirk" && (
        <path d="M15.4 24.3 Q18.4 25.2 21 23.4" stroke="#18181b" strokeWidth="1.1" fill="none" strokeLinecap="round" />
      )}
      {mouth === "calm" && (
        <path d="M16 24.3 L20 24.3" stroke="#18181b" strokeWidth="1" fill="none" strokeLinecap="round" />
      )}
      {mouth === "cute" && (
        <path d="M16.2 24 Q18 25.7 19.8 24" stroke="#be123c" strokeWidth="1.1" fill="none" strokeLinecap="round" />
      )}
      {mouth === "cat" && (
        <path d="M15.6 24 Q16.8 25.1 18 24 Q19.2 25.1 20.4 24" stroke="#18181b" strokeWidth="1" fill="none" strokeLinecap="round" />
      )}
      {mouth === "frown" && (
        <path d="M15.8 24.7 Q18 23.7 20.2 24.7" stroke="#18181b" strokeWidth="1" fill="none" strokeLinecap="round" />
      )}
    </g>
  );
}

export function AnimeAvatarArt({ id }: { id: string }) {
  switch (id) {
    // 1. Straw Cap — gentle hat tip + spinning 4-point adventure gleam
    case "strawhat":
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <motion.g animate={{ rotate: [-3, 3, -3] }} transition={{ duration: 2.8, repeat: Infinity, ease: "easeInOut" }} style={{ transformOrigin: "18px 20px" }}>
            <AnimeFace collarColor="#dc2626" mouth="grin" eyeColor="#18181b" />
            <path d="M10.5 14 L12 11 L15 13 L18 10 L21 13 L24 11 L25.5 14 Z" fill="#18181b" />
            <path d="M12.2 21.3 L15 21.3 M13.6 20.6 L13.6 22" stroke="#991b1b" strokeWidth="0.7" strokeLinecap="round" />
            <ellipse cx="18" cy="11.5" rx="13.5" ry="2.6" fill="#facc15" stroke="#a16207" strokeWidth="0.7" />
            <path d="M10.5 10.8 C11.5 5 24.5 5 25.5 10.8 Z" fill="#fde047" />
            <rect x="10.8" y="9.2" width="14.4" height="2" rx="0.8" fill="#ef4444" />
          </motion.g>
          <motion.path
            d="M30 6 L30.7 8 L32.7 8.7 L30.7 9.4 L30 11.4 L29.3 9.4 L27.3 8.7 L29.3 8 Z"
            fill="#fef08a"
            animate={{ scale: [0.6, 1.25, 0.6], rotate: [0, 90, 180] }}
            transition={{ duration: 2.2, repeat: Infinity }}
            style={{ transformOrigin: "30px 8.7px" }}
          />
        </svg>
      );

    // 2. Blade Ronin — diagonal katana glint sweep
    case "ronin":
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <AnimeFace collarColor="#14532d" mouth="smirk" eyeStyle="scarLeft" eyeColor="#15803d" />
          <path d="M9 15 L11 8 L14.5 11.5 L18 7.5 L21.5 11.5 L25 8 L27 15 L24 13.5 L21 15 L18 12.5 L15 15 L12 13.5 Z" fill="#22c55e" />
          <circle cx="9.2" cy="22.8" r="1" fill="#facc15" />
          <circle cx="9.2" cy="24.5" r="0.9" fill="#facc15" />
          <motion.line
            x1="3"
            y1="30"
            x2="33"
            y2="4"
            stroke="#bbf7d0"
            strokeWidth="2.2"
            strokeLinecap="round"
            animate={{ opacity: [0, 0.95, 0], pathLength: [0.1, 1, 0.1] }}
            transition={{ duration: 2.4, repeat: Infinity, ease: "easeInOut" }}
          />
        </svg>
      );

    // 3. Sky Navigator — gentle hair sway + orbiting starlight
    case "navigator":
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <motion.path
            d="M7 28 C7 14 10 8 18 8 C26 8 29 14 29 28 Z"
            fill="#ea580c"
            animate={{ skewX: [-2, 2, -2] }}
            transition={{ duration: 3, repeat: Infinity, ease: "easeInOut" }}
          />
          <AnimeFace collarColor="#0ea5e9" mouth="cute" eyeStyle="wink" eyeColor="#9a3412" blush="#fb7185" />
          <path d="M9.5 15 C11 8.5 25 8.5 26.5 15 C23 11.5 18 13.8 14 12 Z" fill="#f97316" />
          <motion.circle
            cx="29"
            cy="9"
            r="2"
            fill="#fde047"
            animate={{ y: [0, -3, 0], scale: [0.9, 1.25, 0.9] }}
            transition={{ duration: 2.1, repeat: Infinity }}
          />
        </svg>
      );

    // 4. Flame Ace — rising ember wisps + hat beads
    case "firefist":
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <motion.g animate={{ y: [0, -4, 0], opacity: [0.4, 0.95, 0.4] }} transition={{ duration: 1.5, repeat: Infinity }}>
            <circle cx="8" cy="14" r="2.2" fill="#f97316" />
            <circle cx="28" cy="12" r="2.5" fill="#fb923c" />
            <circle cx="12" cy="7" r="1.5" fill="#fde047" />
          </motion.g>
          <AnimeFace collarColor="#7c2d12" mouth="smirk" eyeColor="#18181b" />
          <path d="M10 14.5 L12.5 11.5 L18 13.5 L23.5 11.5 L26 14.5 Z" fill="#18181b" />
          <ellipse cx="18" cy="11" rx="13" ry="2.2" fill="#ea580c" />
          <path d="M11 10.5 C12 6 24 6 25 10.5 Z" fill="#c2410c" />
          <circle cx="15.5" cy="9" r="1.2" fill="#fde047" />
          <circle cx="20.5" cy="9" r="1.2" fill="#fde047" />
        </svg>
      );

    // 5. Leaf Ninja — swirling blue energy orb behind + fluttering ribbons
    case "shinobi":
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <motion.circle
            cx="28.5"
            cy="27"
            r="4.2"
            fill="#38bdf8"
            opacity="0.7"
            animate={{ scale: [0.85, 1.2, 0.85], rotate: [0, 360] }}
            transition={{ duration: 1.8, repeat: Infinity, ease: "linear" }}
          />
          <AnimeFace collarColor="#ea580c" mouth="grin" eyeColor="#2563eb" />
          {/* Whiskers */}
          <path d="M11.3 20.6 L13.4 20.6 M11.3 22 L13.4 22 M22.6 20.6 L24.7 20.6 M22.6 22 L24.7 22" stroke="#92400e" strokeWidth="0.7" strokeLinecap="round" />
          {/* Spiky golden hair */}
          <path d="M8.5 13.5 L10 7.5 L14 10.5 L18 6.5 L22 10.5 L26 7.5 L27.5 13.5 Z" fill="#facc15" />
          {/* Metal headband */}
          <rect x="9.8" y="12" width="16.4" height="3.1" rx="1" fill="#1e293b" />
          <rect x="14.2" y="12.3" width="7.6" height="2.5" rx="0.6" fill="#cbd5e1" />
          <circle cx="18" cy="13.55" r="0.8" fill="#475569" />
          <motion.path
            d="M26 13.5 Q31 15 33 12.5"
            stroke="#1e293b"
            strokeWidth="1.8"
            fill="none"
            strokeLinecap="round"
            animate={{ d: ["M26 13.5 Q31 15 33 12.5", "M26 13.5 Q30 11 33.5 14", "M26 13.5 Q31 15 33 12.5"] }}
            transition={{ duration: 1.7, repeat: Infinity }}
          />
        </svg>
      );

    // 6. Scarlet Eye — glowing crimson rotating iris spin
    case "crimsonninja":
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <path d="M8 29 C8 12 11 7.5 18 7.5 C25 7.5 28 12 28 29 Z" fill="#09090b" />
          <AnimeFace collarColor="#1e1b4b" mouth="calm" eyeColor="#ef4444" />
          <motion.g
            animate={{ rotate: [0, 360] }}
            transition={{ duration: 3.5, repeat: Infinity, ease: "linear" }}
            style={{ transformOrigin: "13.9px 18.8px" }}
          >
            <circle cx="13.9" cy="18.8" r="1.4" fill="#ef4444" />
            <circle cx="13.9" cy="17.8" r="0.35" fill="#18181b" />
            <circle cx="14.7" cy="19.3" r="0.35" fill="#18181b" />
            <circle cx="13.1" cy="19.3" r="0.35" fill="#18181b" />
          </motion.g>
          <motion.g
            animate={{ rotate: [0, 360] }}
            transition={{ duration: 3.5, repeat: Infinity, ease: "linear" }}
            style={{ transformOrigin: "22.1px 18.8px" }}
          >
            <circle cx="22.1" cy="18.8" r="1.4" fill="#ef4444" />
            <circle cx="22.1" cy="17.8" r="0.35" fill="#18181b" />
            <circle cx="22.9" cy="19.3" r="0.35" fill="#18181b" />
            <circle cx="21.3" cy="19.3" r="0.35" fill="#18181b" />
          </motion.g>
          <path d="M9.5 14 C12 9 24 9 26.5 14 L23.5 12 L18 16.5 L12.5 12 Z" fill="#111827" />
        </svg>
      );

    // 7. Mask Sensei — lightning arcs crackle + tilted headband
    case "copyninja":
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <AnimeFace collarColor="#1e293b" mouth="calm" eyeStyle="wink" eyeColor="#18181b" />
          {/* Dark face mask */}
          <path d="M10.4 20.5 L25.6 20.5 L25 26.5 Q18 29 11 26.5 Z" fill="#0f172a" />
          {/* Gravity-defying silver hair */}
          <path d="M9 13 L7 7 L14 9 L19 5 L23 9.5 L28 7.5 L26 14 Z" fill="#e2e8f0" />
          {/* Tilted headband covering right eye */}
          <path d="M10 12.2 L26.5 14.8 L25.8 19.6 L9.8 15.6 Z" fill="#334155" />
          <rect x="13" y="13.2" width="5.5" height="2" rx="0.5" transform="rotate(9 15 14)" fill="#cbd5e1" />
          <motion.path
            d="M27 24 L31 20 L29 24 L33 22"
            stroke="#38bdf8"
            strokeWidth="1.5"
            fill="none"
            strokeLinecap="round"
            animate={{ opacity: [0, 1, 0, 1, 0] }}
            transition={{ duration: 1.4, repeat: Infinity }}
          />
        </svg>
      );

    // 8. Sakura Kuno — drifting pink petals
    case "cherrykuno":
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <path d="M9 22 C9 10 12 7.5 18 7.5 C24 7.5 27 10 27 22 Z" fill="#f472b6" />
          <AnimeFace collarColor="#be185d" mouth="cute" eyeColor="#16a34a" blush="#fb7185" />
          <path d="M10 13.5 C12 9 24 9 26 13.5 L22 12.2 L18 14.5 L14 12.2 Z" fill="#f472b6" />
          <rect x="10.2" y="10.5" width="15.6" height="2.4" rx="1" fill="#dc2626" />
          <motion.ellipse
            cx="8"
            cy="9"
            rx="1.6"
            ry="0.9"
            fill="#fbcfe8"
            animate={{ x: [0, 14, 22], y: [0, 12, 22], rotate: [0, 180, 360], opacity: [0, 1, 0] }}
            transition={{ duration: 2.8, repeat: Infinity }}
          />
        </svg>
      );

    // 9. Aura Fighter — surging golden power aura
    case "saiyan":
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <motion.path
            d="M4 33 L7 15 L12 18 L15 4 L20 12 L25 5 L27 17 L32 14 L32 33 Z"
            fill="#facc15"
            opacity="0.48"
            animate={{ scaleY: [0.95, 1.12, 0.95], opacity: [0.35, 0.72, 0.35] }}
            transition={{ duration: 0.9, repeat: Infinity }}
            style={{ transformOrigin: "18px 32px" }}
          />
          <AnimeFace collarColor="#ea580c" mouth="grin" eyeColor="#0f172a" />
          <path d="M7 15 L11 8 L14 12 L18 6 L22 12 L26 8 L29 15 L25 13.5 L21 15.5 L18 12.5 L15 15.5 L11 13.5 Z" fill="#18181b" />
        </svg>
      );

    // 10. Silver Aura — orbiting cosmic starlight & aura pulse
    case "ultrainstinct":
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <motion.circle
            cx="18"
            cy="18"
            r="14"
            stroke="#818cf8"
            strokeWidth="1.8"
            fill="none"
            strokeDasharray="6 4"
            animate={{ rotate: [0, 360] }}
            transition={{ duration: 5, repeat: Infinity, ease: "linear" }}
            style={{ transformOrigin: "18px 18px" }}
          />
          <AnimeFace collarColor="#312e81" mouth="calm" eyeColor="#cbd5e1" />
          <path d="M7.5 15 L11 8 L14.5 12 L18 6.5 L21.5 12 L25 8 L28.5 15 L24.5 13.5 L18 15.5 L11.5 13.5 Z" fill="#f8fafc" />
        </svg>
      );

    // 11. Sun Slayer — swaying hanafuda earrings + rising sparks
    case "sunslayer":
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <AnimeFace collarColor="#16a34a" mouth="calm" eyeColor="#7f1d1d" />
          <path d="M12.2 12.2 Q13.5 13.6 15 12" stroke="#991b1b" strokeWidth="1.3" fill="none" />
          <path d="M9.5 14 L12 8.5 L16 11 L19.5 7.5 L23 11 L26.5 14 Z" fill="#450a0a" />
          <motion.rect
            x="8"
            y="22"
            width="2.2"
            height="4"
            rx="0.5"
            fill="#f8fafc"
            animate={{ rotate: [-12, 12, -12] }}
            transition={{ duration: 1.8, repeat: Infinity, ease: "easeInOut" }}
            style={{ transformOrigin: "9.1px 21.5px" }}
          />
          <motion.rect
            x="25.8"
            y="22"
            width="2.2"
            height="4"
            rx="0.5"
            fill="#f8fafc"
            animate={{ rotate: [12, -12, 12] }}
            transition={{ duration: 1.8, repeat: Infinity, ease: "easeInOut" }}
            style={{ transformOrigin: "26.9px 21.5px" }}
          />
        </svg>
      );

    // 12. Bamboo Girl — gentle head tilt + cute heart sparkle
    case "bamboosister":
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <motion.g animate={{ rotate: [-3, 3, -3] }} transition={{ duration: 2.5, repeat: Infinity, ease: "easeInOut" }} style={{ transformOrigin: "18px 22px" }}>
            <path d="M7 31 C7 13 10.5 7.5 18 7.5 C25.5 7.5 29 13 29 31 Z" fill="#18181b" />
            <AnimeFace collarColor="#db2777" eyeStyle="round" eyeColor="#f472b6" mouth="calm" blush="#f472b6" />
            <rect x="13.2" y="22.8" width="9.6" height="3.1" rx="1.4" fill="#22c55e" stroke="#14532d" strokeWidth="0.6" />
            <rect x="21" y="9" width="4" height="2.4" rx="0.8" fill="#f472b6" />
            <path d="M10 14.5 C12 9 24 9 26 14.5 L21 12.5 L15 12.5 Z" fill="#18181b" />
          </motion.g>
          <motion.circle cx="29" cy="10" r="1.5" fill="#f9a8d4" animate={{ y: [0, -3, 0], opacity: [0.5, 1, 0.5] }} transition={{ duration: 1.9, repeat: Infinity }} />
        </svg>
      );

    // 13. Bolt Kid — energetic lightning buzz & zap flash
    case "thunderkid":
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <motion.g animate={{ x: [0, -0.7, 0.7, 0] }} transition={{ duration: 0.45, repeat: Infinity, repeatDelay: 2.2 }}>
            <AnimeFace collarColor="#eab308" eyeStyle="round" mouth="frown" eyeColor="#b45309" blush="#fca5a5" />
            <path d="M9.5 14 L12 8.5 L16 11.5 L18.5 7.5 L22 11.5 L26.5 14 Z" fill="#facc15" />
          </motion.g>
          <motion.path
            d="M27.5 7 L25 12 L28 12 L25.5 17"
            stroke="#fef08a"
            strokeWidth="1.6"
            fill="none"
            strokeLinecap="round"
            animate={{ opacity: [0, 1, 0] }}
            transition={{ duration: 1.1, repeat: Infinity }}
          />
        </svg>
      );

    // 14. Blaze Pillar — radiant flame halo pulse
    case "flamepillar":
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <motion.circle
            cx="18"
            cy="18"
            r="14.5"
            fill="#f97316"
            opacity="0.32"
            animate={{ scale: [0.92, 1.09, 0.92] }}
            transition={{ duration: 1.4, repeat: Infinity }}
            style={{ transformOrigin: "18px 18px" }}
          />
          <AnimeFace collarColor="#f8fafc" mouth="grin" eyeColor="#dc2626" />
          <path d="M9 15 L11 8 L15 11.5 L18 6.5 L21 11.5 L25 8 L27 15 L23 13 L18 14.5 L13 13 Z" fill="#facc15" />
          <path d="M9 15 L11 11 M27 15 L25 11" stroke="#ef4444" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      );

    // 15. Morpho — gentle butterfly wing flutter
    case "butterfly":
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <path d="M9 27 C9 12 12 7.5 18 7.5 C24 7.5 27 12 27 27 Z" fill="#1e1b4b" />
          <AnimeFace collarColor="#c4b5fd" eyeStyle="round" mouth="cute" eyeColor="#7c3aed" blush="#f9a8d4" />
          <path d="M10 14 C12 9 24 9 26 14 L22 12.2 L18 14 L14 12.2 Z" fill="#312e81" />
          <motion.g animate={{ scaleX: [1, 0.55, 1] }} transition={{ duration: 1.2, repeat: Infinity }} style={{ transformOrigin: "26.5px 10px" }}>
            <ellipse cx="24.8" cy="10" rx="2.1" ry="1.4" fill="#a78bfa" />
            <ellipse cx="28.2" cy="10" rx="2.1" ry="1.4" fill="#a78bfa" />
          </motion.g>
        </svg>
      );

    // 16. Six Eyes — glowing Infinity ring + sleek blindfold
    case "sixeyes":
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <motion.circle
            cx="18"
            cy="18"
            r="14.5"
            stroke="#22d3ee"
            strokeWidth="1.2"
            strokeDasharray="3 5"
            fill="none"
            animate={{ rotate: [360, 0] }}
            transition={{ duration: 6, repeat: Infinity, ease: "linear" }}
            style={{ transformOrigin: "18px 18px" }}
          />
          <AnimeFace collarColor="#0f172a" mouth="smirk" eyeColor="#22d3ee" />
          {/* Sleek black blindfold with subtle cyber glint */}
          <motion.rect
            x="9.8"
            y="16.2"
            width="16.4"
            height="4.4"
            rx="1.2"
            fill="#020617"
            animate={{ y: [0, -0.5, 0] }}
            transition={{ duration: 2.6, repeat: Infinity }}
          />
          <motion.circle cx="22.1" cy="18.6" r="1.2" fill="#67e8f9" animate={{ opacity: [0.15, 0.9, 0.15] }} transition={{ duration: 2.6, repeat: Infinity }} />
          {/* Fluffy white hair */}
          <path d="M8 14 L10.5 6.5 L14.5 10.5 L18 5.5 L21.5 10.5 L25.5 6.5 L28 14 L23 12 L18 14 L13 12 Z" fill="#f8fafc" />
        </svg>
      );

    // 17. Cursed King — dark red energy ripple
    case "curseking":
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <motion.circle cx="18" cy="18" r="13.5" stroke="#ef4444" strokeWidth="1.4" fill="none" animate={{ scale: [0.85, 1.15, 0.85], opacity: [0.2, 0.8, 0.2] }} transition={{ duration: 1.7, repeat: Infinity }} style={{ transformOrigin: "18px 18px" }} />
          <AnimeFace collarColor="#18181b" mouth="smirk" eyeColor="#dc2626" />
          <path d="M10 14 L12 8 L16 11 L18 7 L20 11 L24 8 L26 14 Z" fill="#fb7185" />
          {/* Facial curse lines */}
          <path d="M12.5 13 L14.5 13 M21.5 13 L23.5 13 M11.5 21 L13 21.8 M24.5 21 L23 21.8" stroke="#18181b" strokeWidth="1" strokeLinecap="round" />
        </svg>
      );

    // 18. Smash Hero — emerald bio-lightning arcs
    case "heroic":
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <AnimeFace collarColor="#065f46" eyeStyle="round" mouth="grin" eyeColor="#16a34a" blush="#86efac" />
          <path d="M8.5 15 C8.5 7 27.5 7 27.5 15 L24 12 L18 14.5 L12 12 Z" fill="#064e3b" />
          <circle cx="12.5" cy="21" r="0.45" fill="#18181b" />
          <circle cx="13.8" cy="21.5" r="0.45" fill="#18181b" />
          <circle cx="22.2" cy="21.5" r="0.45" fill="#18181b" />
          <circle cx="23.5" cy="21" r="0.45" fill="#18181b" />
          <motion.path d="M6 25 L9 22 L7 20" stroke="#4ade80" strokeWidth="1.4" fill="none" animate={{ opacity: [0, 1, 0] }} transition={{ duration: 0.9, repeat: Infinity }} />
          <motion.path d="M30 25 L27 22 L29 20" stroke="#4ade80" strokeWidth="1.4" fill="none" animate={{ opacity: [1, 0, 1] }} transition={{ duration: 0.9, repeat: Infinity }} />
        </svg>
      );

    // 19. Frost & Fire — dual falling ice & rising ember
    case "frostfire":
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <AnimeFace collarColor="#1e3a8a" eyeStyle="hetero" mouth="calm" />
          {/* Left white hair, Right crimson hair */}
          <path d="M9.5 15 C9.5 8.5 18 8 18 8 L18 14 L13 12.5 Z" fill="#f1f5f9" />
          <path d="M18 8 C18 8 26.5 8.5 26.5 15 L23 12.5 L18 14 Z" fill="#dc2626" />
          <motion.circle cx="7.5" cy="11" r="1.4" fill="#7dd3fc" animate={{ y: [0, 14], opacity: [1, 0] }} transition={{ duration: 2, repeat: Infinity }} />
          <motion.circle cx="28.5" cy="26" r="1.5" fill="#f97316" animate={{ y: [0, -14], opacity: [1, 0] }} transition={{ duration: 1.8, repeat: Infinity }} />
        </svg>
      );

    // 20. Azure Slime — soft aquatic shimmer & droplet bounce
    case "slime":
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <path d="M8 29 C8 12 11 7.5 18 7.5 C25 7.5 28 12 28 29 Z" fill="#38bdf8" />
          <AnimeFace collarColor="#0f172a" eyeStyle="round" mouth="cute" eyeColor="#eab308" />
          <path d="M9.8 14.5 C12 9 24 9 26.2 14.5 L21.5 12.5 L14.5 12.5 Z" fill="#7dd3fc" />
          <motion.ellipse
            cx="28"
            cy="27"
            rx="4.5"
            ry="3.4"
            fill="#0ea5e9"
            stroke="#bae6fd"
            strokeWidth="0.8"
            animate={{ y: [0, -2.5, 0], scaleX: [1, 1.12, 1], scaleY: [1, 0.88, 1] }}
            transition={{ duration: 1.6, repeat: Infinity }}
          />
        </svg>
      );

    // 21. Bolt Assassin — silver assassin dash flicker
    case "silverbolt":
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <AnimeFace collarColor="#1d4ed8" mouth="smirk" eyeColor="#38bdf8" />
          <path d="M8.5 15 L10 8.5 L14 11.5 L18 7.5 L22 11.5 L26 8.5 L27.5 15 L22.5 13 L18 15.5 L13.5 13 Z" fill="#e2e8f0" />
          <motion.line
            x1="6"
            y1="10"
            x2="30"
            y2="10"
            stroke="#93c5fd"
            strokeWidth="1.2"
            animate={{ x: [-8, 8, -8], opacity: [0, 0.85, 0] }}
            transition={{ duration: 1.5, repeat: Infinity }}
          />
        </svg>
      );

    // 22. Neko Chan — twitching cat ears + cute w-mouth
    case "nekochan":
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <motion.polygon points="8,14 10,5 15,11" fill="#ec4899" animate={{ rotate: [0, -8, 0] }} transition={{ duration: 2.1, repeat: Infinity }} style={{ transformOrigin: "11px 12px" }} />
          <motion.polygon points="28,14 26,5 21,11" fill="#ec4899" animate={{ rotate: [0, 8, 0] }} transition={{ duration: 2.1, repeat: Infinity, delay: 0.3 }} style={{ transformOrigin: "25px 12px" }} />
          <AnimeFace collarColor="#f472b6" eyeStyle="round" mouth="cat" eyeColor="#db2777" blush="#fb7185" />
          <path d="M10 14.5 C12 9 24 9 26 14.5 L21 12.2 L15 12.2 Z" fill="#831843" />
        </svg>
      );

    // 23. Chill Cat — cool sunglasses gleam & laid-back nod
    case "shadescat":
      return (
        <motion.svg viewBox="0 0 36 36" className="w-full h-full" animate={{ y: [0, 1.1, 0] }} transition={{ duration: 2.4, repeat: Infinity, ease: "easeInOut" }} aria-hidden="true">
          <polygon points="8,14 10,6.5 15,12" fill="#f5f5f4" />
          <polygon points="28,14 26,6.5 21,12" fill="#f5f5f4" />
          <ellipse cx="18" cy="21" rx="10.5" ry="9" fill="#ffffff" />
          <ellipse cx="11.5" cy="22" rx="1.6" ry="0.9" fill="#fda4af" />
          <ellipse cx="24.5" cy="22" rx="1.6" ry="0.9" fill="#fda4af" />
          <rect x="9.8" y="16" width="7.2" height="4.2" rx="1.2" fill="#09090b" />
          <rect x="19" y="16" width="7.2" height="4.2" rx="1.2" fill="#09090b" />
          <line x1="17" y1="17.8" x2="19" y2="17.8" stroke="#09090b" strokeWidth="1.3" />
          <motion.line x1="11" y1="16.5" x2="14" y2="19.8" stroke="#ffffff" strokeWidth="1.2" animate={{ opacity: [0.2, 0.95, 0.2] }} transition={{ duration: 2, repeat: Infinity }} />
          <path d="M16 22.8 Q17 24 18 22.8 Q19 24 20 22.8" stroke="#18181b" strokeWidth="1.1" fill="none" strokeLinecap="round" />
        </motion.svg>
      );

    // 24. Mochi Pup — floppy bouncing ears & cute pink tongue
    case "pupfluff":
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <motion.ellipse cx="8.5" cy="18" rx="3" ry="6" fill="#e2e8f0" animate={{ rotate: [6, -6, 6] }} transition={{ duration: 1.5, repeat: Infinity }} style={{ transformOrigin: "10px 14px" }} />
          <motion.ellipse cx="27.5" cy="18" rx="3" ry="6" fill="#e2e8f0" animate={{ rotate: [-6, 6, -6] }} transition={{ duration: 1.5, repeat: Infinity }} style={{ transformOrigin: "26px 14px" }} />
          <circle cx="18" cy="19.5" r="9" fill="#ffffff" />
          <circle cx="14.5" cy="17.5" r="1.4" fill="#0f172a" />
          <circle cx="21.5" cy="17.5" r="1.4" fill="#0f172a" />
          <ellipse cx="18" cy="20.2" rx="1.6" ry="1.1" fill="#0f172a" />
          <motion.ellipse cx="18" cy="23.4" rx="1.6" ry="2" fill="#fb7185" animate={{ scaleY: [0.85, 1.2, 0.85] }} transition={{ duration: 0.9, repeat: Infinity }} />
        </svg>
      );

    // 25. Sensei Panda — cool panda shades + bamboo drift
    case "pandaboss":
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <circle cx="10.5" cy="11.5" r="3.4" fill="#0f172a" />
          <circle cx="25.5" cy="11.5" r="3.4" fill="#0f172a" />
          <circle cx="18" cy="19.5" r="9.4" fill="#f8fafc" />
          <motion.g animate={{ y: [0, 0.9, 0] }} transition={{ duration: 2.3, repeat: Infinity }}>
            <rect x="9.5" y="15.5" width="7.2" height="4.2" rx="1.2" fill="#020617" />
            <rect x="19.3" y="15.5" width="7.2" height="4.2" rx="1.2" fill="#020617" />
            <line x1="16.7" y1="17.4" x2="19.3" y2="17.4" stroke="#020617" strokeWidth="1.3" />
          </motion.g>
          <path d="M12 27 Q18 29 24 27 L25 34 L11 34 Z" fill="#1e293b" />
          <motion.ellipse cx="29" cy="10" rx="2.2" ry="0.9" fill="#22c55e" animate={{ rotate: [-15, 20, -15], y: [0, 3, 0] }} transition={{ duration: 2.8, repeat: Infinity }} />
        </svg>
      );

    // 26. Moon Ronin — purple full moon glow & silhouette
    case "moonronin":
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <motion.circle cx="18" cy="15.5" r="10" fill="#c084fc" animate={{ scale: [0.95, 1.07, 0.95], opacity: [0.78, 1, 0.78] }} transition={{ duration: 3, repeat: Infinity }} style={{ transformOrigin: "18px 15.5px" }} />
          <path d="M14 29 L16 21 L20 21 L22 29 Z" fill="#09090b" />
          <circle cx="18" cy="18.2" r="2.6" fill="#09090b" />
          <line x1="9" y1="22.5" x2="27" y2="17.5" stroke="#09090b" strokeWidth="1.4" strokeLinecap="round" />
        </svg>
      );

    // 27. Red Cloud — glowing crimson cloud crest
    case "cloudcrest":
      return (
        <svg viewBox="0 0 36 36" className="w-full h-full" aria-hidden="true">
          <motion.circle cx="18" cy="18" r="14" stroke="#ef4444" strokeWidth="1.3" fill="none" strokeDasharray="5 3" animate={{ rotate: [0, 360] }} transition={{ duration: 9, repeat: Infinity, ease: "linear" }} style={{ transformOrigin: "18px 18px" }} />
          <motion.path
            d="M11 22 C8.5 22 7.5 19 9.8 17.5 C9.5 14 13.5 12 16.5 14 C19 12 24 13.5 23.8 17 C26.8 17.5 27.5 22 24 22 Z"
            fill="#dc2626"
            stroke="#fca5a5"
            strokeWidth="0.9"
            animate={{ y: [0, -1.5, 0] }}
            transition={{ duration: 2.2, repeat: Infinity, ease: "easeInOut" }}
          />
        </svg>
      );

    default:
      return null;
  }
}
