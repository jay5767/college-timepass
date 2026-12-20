/** Mode-specific centerpiece artwork (40-tile Business/Monopoly, 28-tile Bankroll, or Indian Bankroll). */
export function CenterCampusPhoto({
  mode = "monopoly",
}: {
  mode?: "monopoly" | "bankroll" | "bankroll_in";
}) {
  const src =
    mode === "monopoly"
      ? "/business/center-monopoly.jpg"
      : mode === "bankroll_in"
        ? "/business/center-bankroll-in.jpg"
        : "/business/center-bankroll.jpg";
  const alt =
    mode === "monopoly"
      ? "Business Game Centerpiece"
      : mode === "bankroll_in"
        ? "Indian Bankroll Centerpiece"
        : "Bankroll Centerpiece";

  return (
    <div className="absolute inset-0 overflow-hidden select-none pointer-events-none bg-gradient-to-b from-[#070b24] via-[#121740] to-[#080c22] flex items-center justify-center">
      <img
        src={src}
        alt={alt}
        className="w-full h-full object-contain object-center"
      />
      <div className="absolute inset-0 bg-gradient-to-t from-black/25 via-transparent to-black/10" />
    </div>
  );
}

/** Original isometric City Capitol / Bank vector illustration (retained for fallback). */
export function CenterCityHallSvg() {
  return (
    <svg
      viewBox="0 0 240 240"
      className="w-28 h-28 sm:w-44 sm:h-44 drop-shadow-sm select-none pointer-events-none"
      aria-hidden="true"
    >
      <polygon points="120,214 34,166 120,118 206,166" fill="#475569" />
      <polygon points="120,202 44,160 120,118 196,160" fill="#cbd5e1" />
      <ellipse cx="120" cy="94" rx="28" ry="14" fill="#948e79" />
      <path d="M92,94 C92,56 148,56 148,94 Z" fill="#b8b097" />
    </svg>
  );
}

/** Original Monopoly-inspired diagonal center board art (retained for fallback). */
export function CenterMonopolyArt() {
  return (
    <div
      className="absolute inset-0 pointer-events-none select-none overflow-hidden"
      aria-hidden="true"
    >
      <div className="absolute inset-0 flex items-center justify-center">
        <div className="-rotate-[38deg] px-4 py-1.5 sm:px-7 sm:py-2.5 bg-[#d72621] border-2 border-[#1b2e21] shadow-[0_6px_14px_rgba(0,0,0,0.22)]">
          <span className="block text-sm sm:text-2xl font-black tracking-[0.2em] text-white">
            BUSINESS
          </span>
        </div>
      </div>
    </div>
  );
}
