/** Original isometric City Capitol / Bank vector illustration for Bankroll board center. */
export function CenterCityHallSvg() {
  return (
    <svg
      viewBox="0 0 240 240"
      className="w-28 h-28 sm:w-44 sm:h-44 drop-shadow-sm select-none pointer-events-none"
      aria-hidden="true"
    >
      {/* Isometric courtyard plinth */}
      <polygon points="120,214 34,166 120,118 206,166" fill="#475569" />
      <polygon points="120,214 34,166 34,158 120,206" fill="#334155" />
      <polygon points="120,214 206,166 206,158 120,206" fill="#1e293b" />
      <polygon points="120,202 44,160 120,118 196,160" fill="#cbd5e1" />

      {/* Green courtyard lawn beds */}
      <polygon points="120,196 96,183 120,170 144,183" fill="#65a30d" />
      <polygon points="84,176 64,165 84,154 104,165" fill="#84cc16" />
      <polygon points="156,176 136,165 156,154 176,165" fill="#84cc16" />

      {/* Main building walls */}
      <polygon points="74,146 74,104 120,130 120,172" fill="#e5e0d0" />
      <polygon points="120,172 120,130 166,104 166,146" fill="#cfc7b0" />
      {/* Roof terrace */}
      <polygon points="120,130 74,104 120,78 166,104" fill="#e7e1cf" />

      {/* Windows along left & right facades */}
      <polygon points="83,124 83,115 91,120 91,129" fill="#3b596e" />
      <polygon points="98,133 98,124 106,129 106,138" fill="#3b596e" />
      <polygon points="134,138 134,129 142,124 142,133" fill="#2c4456" />
      <polygon points="149,129 149,120 157,115 157,124" fill="#2c4456" />

      {/* Left portico wing with pillars & pediment */}
      <polygon points="82,162 82,130 106,143 106,175" fill="#dfd9c7" />
      <polygon points="80,130 94,116 108,143" fill="#c7bfa8" />
      <rect x="85" y="135" width="4" height="27" fill="#f5f2e8" />
      <rect x="93" y="139" width="4" height="27" fill="#f5f2e8" />
      <rect x="100" y="143" width="4" height="27" fill="#f5f2e8" />

      {/* Right portico wing with pillars & pediment */}
      <polygon points="134,175 134,143 158,130 158,162" fill="#c9c1ab" />
      <polygon points="132,143 146,116 160,130" fill="#b4ac96" />
      <rect x="136" y="143" width="4" height="27" fill="#eae5d7" />
      <rect x="144" y="139" width="4" height="27" fill="#eae5d7" />
      <rect x="152" y="135" width="4" height="27" fill="#eae5d7" />

      {/* Central Classical Dome */}
      <ellipse cx="120" cy="94" rx="28" ry="14" fill="#948e79" />
      <path d="M92,94 C92,56 148,56 148,94 Z" fill="#b8b097" />
      <path d="M120,64 C136,64 148,76 148,94 L120,94 Z" fill="#a29b83" />
      <ellipse cx="120" cy="94" rx="28" ry="9" fill="#6b6656" />
    </svg>
  );
}

/** Original Monopoly-inspired diagonal center board art ("BUSINESS") with Community Chest & Chance decks. */
export function CenterMonopolyArt() {
  return (
    <div
      className="absolute inset-0 pointer-events-none select-none overflow-hidden"
      aria-hidden="true"
    >
      {/* Top-Left Diagonal Community Chest Deck */}
      <div className="absolute top-[9%] left-[7%] -rotate-45 w-[24%] aspect-[1.45/1] rounded border-2 border-dashed border-sky-800/60 bg-sky-200/85 shadow-sm flex flex-col items-center justify-center p-1">
        <span className="text-[6px] sm:text-[9px] font-black uppercase tracking-tight text-sky-950 text-center leading-tight">
          Community Chest
        </span>
      </div>

      {/* Diagonal Center Crimson BUSINESS Crest */}
      <div className="absolute inset-0 flex items-center justify-center">
        <div className="-rotate-[38deg] px-4 py-1.5 sm:px-7 sm:py-2.5 bg-[#d72621] border-2 border-[#1b2e21] shadow-[0_6px_14px_rgba(0,0,0,0.22)]">
          <span className="block text-sm sm:text-2xl font-black tracking-[0.2em] text-white drop-shadow-[0_2px_0_rgba(0,0,0,0.35)]">
            BUSINESS
          </span>
        </div>
      </div>

      {/* Bottom-Right Diagonal Chance Deck */}
      <div className="absolute bottom-[9%] right-[7%] -rotate-45 w-[24%] aspect-[1.45/1] rounded border-2 border-dashed border-amber-900/60 bg-amber-300/90 shadow-sm flex flex-col items-center justify-center p-1">
        <span className="text-xs sm:text-lg font-black text-amber-950 leading-none">?</span>
        <span className="text-[6px] sm:text-[9px] font-black uppercase tracking-wider text-amber-950 leading-none">
          Chance
        </span>
      </div>
    </div>
  );
}
