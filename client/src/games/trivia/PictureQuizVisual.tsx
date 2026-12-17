import { motion } from "framer-motion";

export interface TriviaVisualSpec {
  kind: string;
  key: string;
}

function BohrAtom({ shells, color }: { shells: number[]; color: string }) {
  return (
    <g>
      <circle cx="140" cy="75" r="10" fill={color} />
      {shells.map((electrons, sIdx) => {
        const r = 24 + sIdx * 19;
        return (
          <g key={sIdx}>
            <circle
              cx="140"
              cy="75"
              r={r}
              fill="none"
              stroke="currentColor"
              className="text-[var(--muted)]"
              strokeWidth="1.2"
              strokeDasharray="3 3"
            />
            {Array.from({ length: electrons }).map((_, eIdx) => {
              const ang = (eIdx * 2 * Math.PI) / electrons - Math.PI / 2;
              const cx = 140 + Math.cos(ang) * r;
              const cy = 75 + Math.sin(ang) * r;
              return (
                <circle
                  key={eIdx}
                  cx={cx}
                  cy={cy}
                  r="4"
                  fill="#0ea5e9"
                  stroke="#ffffff"
                  strokeWidth="1.2"
                />
              );
            })}
          </g>
        );
      })}
    </g>
  );
}

function VisualArtwork({ spec }: { spec: TriviaVisualSpec }) {
  const { key } = spec;

  switch (key) {
    /* ========= LANDMARKS ========= */
    case "eiffel-tower":
      return (
        <g stroke="#f59e0b" strokeWidth="2.5" fill="none" strokeLinejoin="round">
          <path d="M100 135 Q128 95 135 20 L145 20 Q152 95 180 135" fill="rgba(245,158,11,0.12)" />
          <path d="M118 135 A22 22 0 0 1 162 135" />
          <line x1="115" y1="100" x2="165" y2="100" />
          <line x1="126" y1="68" x2="154" y2="68" />
          <line x1="140" y1="10" x2="140" y2="20" />
          <line x1="110" y1="135" x2="170" y2="100" strokeWidth="1.2" opacity="0.6" />
          <line x1="170" y1="135" x2="110" y2="100" strokeWidth="1.2" opacity="0.6" />
        </g>
      );

    case "taj-mahal":
      return (
        <g fill="rgba(241,245,249,0.85)" stroke="#94a3b8" strokeWidth="1.8">
          <rect x="65" y="122" width="150" height="12" rx="2" />
          <rect x="92" y="78" width="96" height="44" rx="2" />
          <path d="M124 122 L124 94 A16 16 0 0 1 156 94 L156 122 Z" fill="#334155" />
          <path d="M114 78 C110 52 140 42 140 34 C140 42 170 52 166 78 Z" />
          <line x1="140" y1="24" x2="140" y2="34" stroke="#f59e0b" strokeWidth="2" />
          <circle cx="106" cy="70" r="8" />
          <circle cx="174" cy="70" r="8" />
          <rect x="70" y="55" width="7" height="67" />
          <rect x="203" y="55" width="7" height="67" />
        </g>
      );

    case "pyramids-giza":
      return (
        <g>
          <polygon points="45,130 110,45 175,130" fill="#eab308" opacity="0.9" />
          <polygon points="110,45 175,130 135,130" fill="#ca8a04" />
          <polygon points="135,130 185,62 235,130" fill="#facc15" opacity="0.92" />
          <polygon points="185,62 235,130 202,130" fill="#a16207" />
          <circle cx="228" cy="34" r="14" fill="#f97316" opacity="0.8" />
        </g>
      );

    case "statue-liberty":
      return (
        <g stroke="#10b981" strokeWidth="2.2" fill="rgba(16,185,129,0.2)">
          <rect x="115" y="108" width="50" height="28" rx="3" />
          <path d="M126 108 L131 58 L149 58 L154 108 Z" />
          <circle cx="140" cy="48" r="8" />
          <path d="M130 44 L140 32 L150 44" fill="none" />
          <path d="M148 64 L172 30" strokeWidth="3.5" strokeLinecap="round" />
          <circle cx="172" cy="24" r="5" fill="#f59e0b" stroke="#f59e0b" />
        </g>
      );

    case "colosseum":
      return (
        <g stroke="#d97706" strokeWidth="1.8" fill="rgba(217,119,6,0.18)">
          <path d="M55 128 L55 56 Q140 42 225 74 L225 128 Z" />
          {[72, 98, 124, 150, 176, 202].map((x) => (
            <g key={x}>
              <path d={`M${x - 7} 126 L${x - 7} 105 A7 7 0 0 1 ${x + 7} 105 L${x + 7} 126 Z`} fill="var(--bg)" />
              {x < 190 && (
                <path d={`M${x - 7} 96 L${x - 7} 78 A7 7 0 0 1 ${x + 7} 78 L${x + 7} 96 Z`} fill="var(--bg)" />
              )}
            </g>
          ))}
        </g>
      );

    case "sydney-opera":
      return (
        <g>
          <path d="M40 124 Q65 55 108 115 Z" fill="#f8fafc" stroke="#64748b" strokeWidth="2" />
          <path d="M88 124 Q122 32 172 115 Z" fill="#ffffff" stroke="#475569" strokeWidth="2" />
          <path d="M150 124 Q185 52 225 118 Z" fill="#f1f5f9" stroke="#64748b" strokeWidth="2" />
          <path d="M25 126 Q140 120 255 126" stroke="#0ea5e9" strokeWidth="3" fill="none" />
        </g>
      );

    case "leaning-pisa":
      return (
        <g transform="rotate(7 140 130)">
          <rect x="116" y="34" width="48" height="96" rx="4" fill="rgba(226,232,240,0.9)" stroke="#64748b" strokeWidth="2" />
          {[48, 66, 84, 102, 120].map((y) => (
            <line key={y} x1="114" y1={y} x2="166" y2={y} stroke="#475569" strokeWidth="2" />
          ))}
          <rect x="124" y="20" width="32" height="14" rx="2" fill="#cbd5e1" stroke="#475569" strokeWidth="1.8" />
        </g>
      );

    case "mount-fuji":
      return (
        <g>
          <circle cx="140" cy="70" r="46" fill="rgba(244,63,94,0.18)" />
          <polygon points="35,130 118,45 162,45 245,130" fill="#334155" />
          <polygon points="104,60 118,45 162,45 176,60 156,56 140,66 122,56" fill="#ffffff" />
        </g>
      );

    case "golden-gate":
      return (
        <g stroke="#ea580c" strokeWidth="3" fill="none">
          <line x1="25" y1="110" x2="255" y2="110" strokeWidth="4" />
          <line x1="82" y1="30" x2="82" y2="132" strokeWidth="6" />
          <line x1="198" y1="30" x2="198" y2="132" strokeWidth="6" />
          <path d="M25 90 Q55 110 82 32 Q140 120 198 32 Q225 110 255 90" strokeWidth="2.5" />
          {[95, 112, 129, 146, 163, 180].map((x) => (
            <line key={x} x1={x} y1="78" x2={x} y2="110" strokeWidth="1.2" opacity="0.7" />
          ))}
        </g>
      );

    case "india-gate":
    case "gateway-india":
      return (
        <g fill={key === "india-gate" ? "#d97706" : "#78716c"} stroke="#451a03" strokeWidth="1.8">
          <rect x="75" y="42" width="130" height="90" rx="2" />
          <path d="M115 132 L115 80 A25 25 0 0 1 165 80 L165 132 Z" fill="var(--bg)" />
          <rect x="65" y="34" width="150" height="10" rx="2" />
          {key === "gateway-india" && (
            <>
              <circle cx="85" cy="30" r="7" />
              <circle cx="140" cy="24" r="11" />
              <circle cx="195" cy="30" r="7" />
            </>
          )}
        </g>
      );

    case "christ-redeemer":
      return (
        <g stroke="#0ea5e9" strokeWidth="2.5" fill="rgba(14,165,233,0.16)">
          <path d="M70 135 L112 96 L168 96 L210 135 Z" fill="#334155" stroke="none" />
          <line x1="140" y1="34" x2="140" y2="98" strokeWidth="7" strokeLinecap="round" />
          <line x1="88" y1="50" x2="192" y2="50" strokeWidth="6" strokeLinecap="round" />
          <circle cx="140" cy="26" r="7" />
        </g>
      );

    case "stonehenge":
      return (
        <g fill="#64748b" stroke="#334155" strokeWidth="1.5">
          {[55, 85, 118, 152, 185, 215].map((x, i) => (
            <rect key={x} x={x} y={64 + (i % 2) * 6} width="16" height={64 - (i % 2) * 6} rx="2" />
          ))}
          <rect x="48" y="52" width="60" height="14" rx="2" />
          <rect x="112" y="52" width="62" height="14" rx="2" />
          <rect x="178" y="58" width="58" height="13" rx="2" />
        </g>
      );

    case "big-ben":
      return (
        <g fill="#d97706" stroke="#78350f" strokeWidth="1.8">
          <rect x="120" y="45" width="40" height="88" />
          <polygon points="116,45 140,15 164,45" />
          <circle cx="140" cy="65" r="14" fill="#fef3c7" stroke="#78350f" strokeWidth="2" />
          <line x1="140" y1="65" x2="140" y2="55" stroke="#111" strokeWidth="2" />
          <line x1="140" y1="65" x2="148" y2="65" stroke="#111" strokeWidth="2" />
        </g>
      );

    case "burj-khalifa":
      return (
        <g fill="rgba(14,165,233,0.25)" stroke="#0ea5e9" strokeWidth="1.8">
          <rect x="114" y="106" width="52" height="30" />
          <rect x="122" y="82" width="36" height="24" />
          <rect x="128" y="56" width="24" height="26" />
          <rect x="134" y="32" width="12" height="24" />
          <line x1="140" y1="10" x2="140" y2="32" strokeWidth="2.5" />
        </g>
      );

    case "parthenon":
      return (
        <g stroke="#94a3b8" strokeWidth="2" fill="rgba(226,232,240,0.8)">
          <polygon points="52,55 140,26 228,55" />
          <rect x="52" y="122" width="176" height="10" />
          {[65, 90, 115, 140, 165, 190, 215].map((x) => (
            <rect key={x} x={x - 5} y="55" width="10" height="67" />
          ))}
        </g>
      );

    case "charminar":
      return (
        <g fill="rgba(245,158,11,0.2)" stroke="#d97706" strokeWidth="2">
          <rect x="90" y="65" width="100" height="65" />
          <path d="M122 130 L122 92 A18 18 0 0 1 158 92 L158 130 Z" fill="var(--bg)" />
          <rect x="86" y="30" width="10" height="100" />
          <rect x="184" y="30" width="10" height="100" />
          <circle cx="91" cy="24" r="6" />
          <circle cx="189" cy="24" r="6" />
        </g>
      );

    case "hawa-mahal":
      return (
        <g fill="rgba(244,63,94,0.22)" stroke="#e11d48" strokeWidth="1.8">
          <path d="M75 130 L95 45 L140 24 L185 45 L205 130 Z" />
          {[55, 75, 95, 115].map((y) =>
            [105, 122, 140, 158, 175].map((x) => (
              <circle key={`${x}-${y}`} cx={x} cy={y} r="3.5" fill="var(--bg)" />
            ))
          )}
        </g>
      );

    case "qutub-minar":
      return (
        <g fill="rgba(180,83,9,0.3)" stroke="#b45309" strokeWidth="2">
          <polygon points="118,134 128,22 152,22 162,134" />
          {[46, 72, 100].map((y) => (
            <line key={y} x1="120" y1={y} x2="160" y2={y} strokeWidth="3" />
          ))}
        </g>
      );

    case "machu-picchu":
      return (
        <g>
          <path d="M25 130 L85 50 L130 92 L185 32 L255 130 Z" fill="#10b981" opacity="0.3" />
          {[92, 104, 116].map((y, idx) => (
            <rect
              key={y}
              x={85 - idx * 14}
              y={y}
              width={70 + idx * 28}
              height="8"
              rx="2"
              fill="#64748b"
            />
          ))}
        </g>
      );

    case "petra-treasury":
      return (
        <g fill="rgba(244,63,94,0.22)" stroke="#be123c" strokeWidth="2">
          <rect x="75" y="25" width="130" height="108" />
          <polygon points="90,72 140,52 190,72" />
          {[95, 118, 162, 185].map((x) => (
            <line key={x} x1={x} y1="72" x2={x} y2="128" strokeWidth="4" />
          ))}
          <rect x="128" y="96" width="24" height="34" fill="var(--bg)" />
        </g>
      );

    case "tower-bridge":
      return (
        <g stroke="#0284c7" strokeWidth="2.5" fill="rgba(2,132,199,0.2)">
          <rect x="72" y="34" width="24" height="92" />
          <rect x="184" y="34" width="24" height="92" />
          <polygon points="70,34 84,16 98,34" />
          <polygon points="182,34 196,16 210,34" />
          <line x1="96" y1="50" x2="184" y2="50" strokeWidth="4" />
          <line x1="30" y1="112" x2="250" y2="112" strokeWidth="3.5" />
        </g>
      );

    case "konark-wheel":
      return (
        <g stroke="#d97706" strokeWidth="2.5" fill="none">
          <circle cx="140" cy="75" r="52" fill="rgba(217,119,6,0.12)" />
          <circle cx="140" cy="75" r="12" fill="#d97706" />
          {Array.from({ length: 12 }).map((_, i) => {
            const ang = (i * 30 * Math.PI) / 180;
            return (
              <line
                key={i}
                x1={140 + Math.cos(ang) * 12}
                y1={75 + Math.sin(ang) * 12}
                x2={140 + Math.cos(ang) * 52}
                y2={75 + Math.sin(ang) * 52}
              />
            );
          })}
        </g>
      );

    case "sanchi-stupa":
      return (
        <g fill="rgba(245,158,11,0.2)" stroke="#b45309" strokeWidth="2">
          <path d="M68 126 A72 64 0 0 1 212 126 Z" />
          <rect x="126" y="48" width="28" height="14" />
          <line x1="140" y1="26" x2="140" y2="48" />
          <line x1="130" y1="32" x2="150" y2="32" strokeWidth="3" />
          <rect x="50" y="126" width="180" height="8" />
        </g>
      );

    case "chichen-itza":
      return (
        <g fill="rgba(16,185,129,0.22)" stroke="#059669" strokeWidth="1.8">
          {[0, 1, 2, 3, 4].map((step) => (
            <rect
              key={step}
              x={55 + step * 14}
              y={114 - step * 18}
              width={170 - step * 28}
              height="18"
            />
          ))}
          <rect x="122" y="24" width="36" height="18" />
        </g>
      );

    case "brihadisvara":
    case "angkor-wat":
    case "sagrada-familia":
      return (
        <g fill="rgba(139,92,246,0.2)" stroke="#7c3aed" strokeWidth="2">
          <polygon points="85,130 140,22 195,130" />
          <polygon points="52,130 82,64 112,130" />
          <polygon points="168,130 198,64 228,130" />
          <line x1="140" y1="12" x2="140" y2="24" />
        </g>
      );

    case "rani-ki-vav":
      return (
        <g stroke="#0ea5e9" strokeWidth="2" fill="rgba(14,165,233,0.12)">
          {[0, 1, 2, 3, 4].map((t) => (
            <rect key={t} x={50 + t * 14} y={32 + t * 18} width={180 - t * 28} height="16" rx="2" />
          ))}
          <rect x="112" y="122" width="56" height="14" fill="#0284c7" />
        </g>
      );

    case "gol-gumbaz":
      return (
        <g fill="rgba(226,232,240,0.65)" stroke="#64748b" strokeWidth="2">
          <rect x="82" y="76" width="116" height="56" />
          <path d="M88 76 A52 50 0 0 1 192 76 Z" />
          <rect x="74" y="44" width="8" height="88" />
          <rect x="198" y="44" width="8" height="88" />
        </g>
      );

    /* ========= SCIENCE / MATH / TECH DIAGRAMS ========= */
    case "prism-rainbow":
      return (
        <g>
          <line x1="20" y1="90" x2="108" y2="70" stroke="#ffffff" strokeWidth="4" />
          <polygon points="140,26 92,118 188,118" fill="rgba(14,165,233,0.25)" stroke="#38bdf8" strokeWidth="2.5" />
          {["#ef4444", "#f97316", "#eab308", "#22c55e", "#3b82f6", "#8b5cf6"].map((c, idx) => (
            <line key={c} x1="168" y1="74" x2="260" y2={48 + idx * 14} stroke={c} strokeWidth="3.5" />
          ))}
        </g>
      );

    case "dna-helix":
      return (
        <g fill="none" strokeWidth="3.5">
          <path d="M50 50 Q95 100 140 50 T230 50" stroke="#0ea5e9" />
          <path d="M50 100 Q95 50 140 100 T230 100" stroke="#ec4899" />
          {[68, 95, 122, 158, 185, 212].map((x) => (
            <line key={x} x1={x} y1="62" x2={x} y2="88" stroke="#f59e0b" strokeWidth="2" />
          ))}
        </g>
      );

    case "bohr-carbon":
      return <BohrAtom shells={[2, 4]} color="#64748b" />;
    case "bohr-oxygen":
      return <BohrAtom shells={[2, 6]} color="#ef4444" />;
    case "bohr-sodium":
      return <BohrAtom shells={[2, 8, 1]} color="#f59e0b" />;

    case "saturn-rings":
      return (
        <g>
          <ellipse cx="140" cy="75" rx="85" ry="22" fill="none" stroke="#fbbf24" strokeWidth="7" transform="rotate(-14 140 75)" opacity="0.85" />
          <circle cx="140" cy="75" r="34" fill="#d97706" />
          <path d="M62 88 A85 22 -14 0 0 218 62" fill="none" stroke="#fde68a" strokeWidth="5" />
        </g>
      );

    case "lunar-eclipse":
      return (
        <g>
          <circle cx="48" cy="75" r="24" fill="#f59e0b" />
          <circle cx="142" cy="75" r="18" fill="#0ea5e9" />
          <polygon points="142,57 238,65 238,85 142,93" fill="rgba(15,23,42,0.45)" />
          <circle cx="222" cy="75" r="10" fill="#dc2626" />
        </g>
      );

    case "solar-eclipse":
      return (
        <g>
          <circle cx="48" cy="75" r="26" fill="#f59e0b" />
          <circle cx="132" cy="75" r="10" fill="#64748b" />
          <polygon points="132,65 215,75 132,85" fill="rgba(15,23,42,0.5)" />
          <circle cx="220" cy="75" r="19" fill="#0ea5e9" />
        </g>
      );

    case "right-triangle-345":
      return (
        <g stroke="#0ea5e9" strokeWidth="3" fill="rgba(14,165,233,0.12)">
          <polygon points="75,120 75,36 205,120" />
          <rect x="75" y="106" width="14" height="14" fill="none" strokeWidth="2" />
          <text x="58" y="82" fill="currentColor" fontSize="14" fontWeight="700" stroke="none">3</text>
          <text x="136" y="138" fill="currentColor" fontSize="14" fontWeight="700" stroke="none">4</text>
          <text x="148" y="70" fill="#f59e0b" fontSize="15" fontWeight="900" stroke="none">c = ?</text>
        </g>
      );

    case "water-molecule":
      return (
        <g>
          <line x1="140" y1="62" x2="94" y2="104" stroke="currentColor" strokeWidth="5" />
          <line x1="140" y1="62" x2="186" y2="104" stroke="currentColor" strokeWidth="5" />
          <circle cx="140" cy="62" r="22" fill="#ef4444" />
          <circle cx="94" cy="104" r="14" fill="#e2e8f0" stroke="#64748b" strokeWidth="2" />
          <circle cx="186" cy="104" r="14" fill="#e2e8f0" stroke="#64748b" strokeWidth="2" />
          <text x="140" y="67" textAnchor="middle" fill="#fff" fontSize="14" fontWeight="800">O</text>
          <text x="94" y="109" textAnchor="middle" fill="#111" fontSize="12" fontWeight="800">H</text>
          <text x="186" y="109" textAnchor="middle" fill="#111" fontSize="12" fontWeight="800">H</text>
        </g>
      );

    case "compass-rose":
      return (
        <g stroke="currentColor" strokeWidth="2" fill="none">
          <circle cx="140" cy="75" r="48" />
          <polygon points="140,22 148,75 132,75" fill="#ef4444" stroke="none" />
          <polygon points="140,128 148,75 132,75" fill="#64748b" stroke="none" />
          <text x="140" y="18" textAnchor="middle" fill="currentColor" fontSize="12" fontWeight="800" stroke="none">N</text>
          <text x="202" y="80" textAnchor="middle" fill="currentColor" fontSize="12" fontWeight="800" stroke="none">E</text>
          <text x="140" y="142" textAnchor="middle" fill="currentColor" fontSize="12" fontWeight="800" stroke="none">S</text>
          <text x="76" y="80" textAnchor="middle" fill="#f59e0b" fontSize="14" fontWeight="900" stroke="none">?</text>
        </g>
      );

    case "resistor-zigzag":
      return (
        <path
          d="M40 75 L82 75 L92 52 L112 98 L132 52 L152 98 L172 52 L192 98 L202 75 L240 75"
          fill="none"
          stroke="#f59e0b"
          strokeWidth="4.5"
          strokeLinejoin="round"
        />
      );

    case "capacitor-plates":
      return (
        <g stroke="#0ea5e9" strokeWidth="4.5">
          <line x1="40" y1="75" x2="124" y2="75" />
          <line x1="124" y1="36" x2="124" y2="114" />
          <line x1="156" y1="36" x2="156" y2="114" />
          <line x1="156" y1="75" x2="240" y2="75" />
        </g>
      );

    case "diode-arrow":
      return (
        <g stroke="#10b981" strokeWidth="4" fill="rgba(16,185,129,0.2)">
          <line x1="45" y1="75" x2="110" y2="75" />
          <polygon points="110,45 110,105 168,75" />
          <line x1="168" y1="42" x2="168" y2="108" />
          <line x1="168" y1="75" x2="235" y2="75" />
        </g>
      );

    case "treble-clef":
      return (
        <g fill="none" stroke="#8b5cf6" strokeWidth="3">
          {[45, 60, 75, 90, 105].map((y) => (
            <line key={y} x1="45" y1={y} x2="235" y2={y} stroke="currentColor" className="text-[var(--border)]" strokeWidth="1.5" />
          ))}
          <path d="M142 122 C154 122 162 110 156 96 C150 84 128 84 128 65 C128 42 152 24 148 16 C144 10 132 24 134 52 L144 124 C144 134 132 138 128 130" strokeWidth="4.5" strokeLinecap="round" />
        </g>
      );

    case "chess-knight":
      return (
        <path
          d="M110 126 L174 126 L170 112 L154 104 Q165 65 152 38 L142 26 L132 38 Q112 42 104 62 L116 74 Q130 68 134 78 Q122 92 114 112 Z"
          fill="#6366f1"
          stroke="#ffffff"
          strokeWidth="2"
        />
      );

    case "hexagon-6":
      return (
        <polygon
          points="140,25 186,50 186,100 140,125 94,100 94,50"
          fill="rgba(16,185,129,0.22)"
          stroke="#10b981"
          strokeWidth="4"
        />
      );

    case "octagon-stop":
      return (
        <polygon
          points="118,22 162,22 192,52 192,98 162,128 118,128 88,98 88,52"
          fill="#ef4444"
          stroke="#ffffff"
          strokeWidth="3"
        />
      );

    case "thermometer-boiling":
      return (
        <g>
          <rect x="128" y="20" width="24" height="92" rx="12" fill="none" stroke="currentColor" strokeWidth="3" />
          <circle cx="140" cy="116" r="18" fill="#ef4444" />
          <rect x="134" y="34" width="12" height="76" rx="6" fill="#ef4444" />
          <line x1="158" y1="36" x2="180" y2="36" stroke="#f59e0b" strokeWidth="2.5" />
          <text x="186" y="41" fill="#f59e0b" fontSize="14" fontWeight="900">? °C</text>
        </g>
      );

    case "traffic-olympic":
      return (
        <g fill="none" strokeWidth="4.5">
          <circle cx="90" cy="64" r="22" stroke="#2563eb" />
          <circle cx="140" cy="64" r="22" stroke="currentColor" />
          <circle cx="190" cy="64" r="22" stroke="#ef4444" />
          <circle cx="115" cy="88" r="22" stroke="#eab308" />
          <circle cx="165" cy="88" r="22" stroke="#22c55e" />
        </g>
      );

    case "india-chakra":
      return (
        <g stroke="#1d4ed8" fill="none">
          <circle cx="140" cy="75" r="48" strokeWidth="5" />
          <circle cx="140" cy="75" r="8" fill="#1d4ed8" />
          {Array.from({ length: 24 }).map((_, i) => {
            const ang = (i * 15 * Math.PI) / 180;
            return (
              <line
                key={i}
                x1={140 + Math.cos(ang) * 8}
                y1={75 + Math.sin(ang) * 8}
                x2={140 + Math.cos(ang) * 46}
                y2={75 + Math.sin(ang) * 46}
                strokeWidth="1.8"
              />
            );
          })}
        </g>
      );

    case "hazard-bio":
      return (
        <g fill="none" stroke="#f59e0b" strokeWidth="5">
          <circle cx="140" cy="54" r="24" />
          <circle cx="120" cy="88" r="24" />
          <circle cx="160" cy="88" r="24" />
          <circle cx="140" cy="76" r="10" fill="var(--bg)" />
        </g>
      );

    case "hazard-rad":
      return (
        <g fill="#eab308" stroke="#111111" strokeWidth="2">
          <circle cx="140" cy="75" r="52" />
          <circle cx="140" cy="75" r="10" fill="#111" />
          {[0, 120, 240].map((deg) => (
            <path
              key={deg}
              d="M140,75 L122,36 A44,44 0 0 1 158,36 Z"
              fill="#111"
              transform={`rotate(${deg} 140 75)`}
            />
          ))}
        </g>
      );

    case "basketball-court":
      return (
        <g stroke="#f97316" strokeWidth="2.5" fill="rgba(249,115,22,0.12)">
          <rect x="45" y="25" width="190" height="100" />
          <line x1="140" y1="25" x2="140" y2="125" />
          <circle cx="140" cy="75" r="18" fill="none" />
          <rect x="45" y="54" width="38" height="42" />
          <path d="M45 36 Q105 75 45 114" fill="none" />
          <rect x="197" y="54" width="38" height="42" />
          <path d="M235 36 Q175 75 235 114" fill="none" />
        </g>
      );

    case "cricket-pitch":
      return (
        <g>
          <ellipse cx="140" cy="75" rx="95" ry="54" fill="rgba(34,197,94,0.2)" stroke="#22c55e" strokeWidth="2.5" />
          <rect x="104" y="65" width="72" height="20" fill="#fde68a" stroke="#b45309" strokeWidth="1.5" />
          <line x1="112" y1="67" x2="112" y2="83" stroke="#111" strokeWidth="2" />
          <line x1="168" y1="67" x2="168" y2="83" stroke="#111" strokeWidth="2" />
        </g>
      );

    case "traffic-recycle":
      return (
        <g stroke="#22c55e" strokeWidth="4.5" fill="none" strokeLinecap="round" strokeLinejoin="round">
          <path d="M116 44 L140 24 L164 44" />
          <path d="M188 86 L176 116 L146 112" />
          <path d="M100 112 L88 84 L112 64" />
          <polygon points="140,22 152,32 138,38" fill="#22c55e" />
        </g>
      );

    case "ph-scale":
      return (
        <g>
          {[
            "#ef4444", "#f97316", "#f59e0b", "#eab308", "#84cc16",
            "#22c55e", "#10b981", "#06b6d4", "#0ea5e9", "#3b82f6", "#6366f1", "#8b5cf6",
          ].map((c, i) => (
            <rect key={c} x={34 + i * 17.5} y="56" width="16" height="36" rx="2" fill={c} />
          ))}
          <text x="140" y="45" textAnchor="middle" fill="#22c55e" fontSize="13" fontWeight="900">pH = 7.0 (?)</text>
          <text x="42" y="108" fill="currentColor" fontSize="11" fontWeight="700">0</text>
          <text x="234" y="108" fill="currentColor" fontSize="11" fontWeight="700">14</text>
        </g>
      );

    case "mitosis-phase":
      return (
        <g>
          <ellipse cx="140" cy="75" rx="76" ry="52" fill="rgba(139,92,246,0.12)" stroke="#8b5cf6" strokeWidth="2.5" />
          {[52, 68, 84, 100].map((y) => (
            <g key={y}>
              <line x1="68" y1="75" x2="132" y2={y} stroke="currentColor" strokeDasharray="3 3" opacity="0.4" />
              <line x1="212" y1="75" x2="148" y2={y} stroke="currentColor" strokeDasharray="3 3" opacity="0.4" />
              <path d={`M134 ${y - 5} L146 ${y + 5} M146 ${y - 5} L134 ${y + 5}`} stroke="#ec4899" strokeWidth="3.5" strokeLinecap="round" />
            </g>
          ))}
        </g>
      );

    case "wave-transverse":
    case "wave-wavelength":
      return (
        <g>
          <line x1="30" y1="75" x2="250" y2="75" stroke="currentColor" opacity="0.4" strokeDasharray="4 4" />
          <path d="M35 75 Q65 20 95 75 T155 75 T215 75" fill="none" stroke="#0ea5e9" strokeWidth="4" />
          {key === "wave-transverse" ? (
            <line x1="65" y1="75" x2="65" y2="48" stroke="#f59e0b" strokeWidth="3.5" />
          ) : (
            <line x1="65" y1="44" x2="185" y2="44" stroke="#f59e0b" strokeWidth="3" />
          )}
          <text x={key === "wave-transverse" ? 72 : 125} y={key === "wave-transverse" ? 66 : 36} fill="#f59e0b" fontSize="13" fontWeight="900">
            ?
          </text>
        </g>
      );

    case "logic-and":
      return (
        <g stroke="#0ea5e9" strokeWidth="3.5" fill="rgba(14,165,233,0.16)">
          <line x1="55" y1="55" x2="95" y2="55" />
          <line x1="55" y1="95" x2="95" y2="95" />
          <path d="M95 40 L145 40 A35 35 0 0 1 145 110 L95 110 Z" />
          <line x1="180" y1="75" x2="225" y2="75" />
        </g>
      );

    case "logic-or":
    case "logic-xor":
      return (
        <g stroke="#8b5cf6" strokeWidth="3.5" fill="rgba(139,92,246,0.16)">
          <line x1="50" y1="55" x2="98" y2="55" />
          <line x1="50" y1="95" x2="98" y2="95" />
          {key === "logic-xor" && <path d="M84 40 Q100 75 84 110" fill="none" />}
          <path d="M94 40 Q110 75 94 110 Q150 110 185 75 Q150 40 94 40 Z" />
          <line x1="185" y1="75" x2="230" y2="75" />
        </g>
      );

    case "logic-not":
      return (
        <g stroke="#f43f5e" strokeWidth="3.5" fill="rgba(244,63,94,0.16)">
          <line x1="55" y1="75" x2="105" y2="75" />
          <polygon points="105,42 105,108 165,75" />
          <circle cx="173" cy="75" r="7" fill="var(--bg)" />
          <line x1="180" y1="75" x2="225" y2="75" />
        </g>
      );

    case "constellation-orion":
      return (
        <g>
          <rect x="35" y="14" width="210" height="122" rx="14" fill="#0f172a" />
          <polyline points="92,32 184,36 154,75 190,118 96,120 126,75 92,32" fill="none" stroke="rgba(148,163,184,0.45)" strokeWidth="1.2" />
          {[
            [92, 32, 6, "#f97316"], [184, 36, 4.5, "#93c5fd"],
            [126, 75, 4.5, "#fff"], [140, 75, 4.5, "#fff"], [154, 75, 4.5, "#fff"],
            [96, 120, 4.5, "#fff"], [190, 118, 6, "#38bdf8"],
          ].map(([x, y, r, c], idx) => (
            <circle key={idx} cx={Number(x)} cy={Number(y)} r={Number(r)} fill={String(c)} />
          ))}
        </g>
      );

    case "constellation-dipper":
      return (
        <g>
          <rect x="35" y="14" width="210" height="122" rx="14" fill="#0f172a" />
          <polyline points="62,48 92,42 118,54 142,68 148,100 186,98 192,66 142,68" fill="none" stroke="rgba(148,163,184,0.5)" strokeWidth="1.5" />
          {[[62,48],[92,42],[118,54],[142,68],[148,100],[186,98],[192,66]].map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r="4.5" fill="#fef08a" />
          ))}
        </g>
      );

    case "solar-system-order":
      return (
        <g>
          <circle cx="32" cy="75" r="22" fill="#f59e0b" />
          {[
            [72, 6, "#94a3b8"], [98, 9, "#eab308"], [132, 10, "#0ea5e9"], [174, 9, "#ef4444"], [225, 18, "#d97706"],
          ].map(([x, r, c], i) => (
            <g key={i}>
              <circle cx={Number(x)} cy="75" r={Number(r)} fill={String(c)} />
              {i === 3 && <text x={Number(x)} y="54" textAnchor="middle" fill="#ef4444" fontSize="13" fontWeight="900">?</text>}
            </g>
          ))}
        </g>
      );

    case "magnetic-field":
      return (
        <g>
          <rect x="85" y="60" width="55" height="30" fill="#ef4444" />
          <rect x="140" y="60" width="55" height="30" fill="#3b82f6" />
          <text x="112" y="80" textAnchor="middle" fill="#fff" fontWeight="800" fontSize="13">N</text>
          <text x="167" y="80" textAnchor="middle" fill="#fff" fontWeight="800" fontSize="13">S</text>
          <path d="M98 60 C98 18 182 18 182 60" fill="none" stroke="currentColor" strokeDasharray="4 3" />
          <path d="M98 90 C98 132 182 132 182 90" fill="none" stroke="currentColor" strokeDasharray="4 3" />
        </g>
      );

    case "convex-lens":
      return (
        <g stroke="#0ea5e9" strokeWidth="2.5" fill="rgba(14,165,233,0.16)">
          <path d="M128 24 Q152 75 128 126 Q104 75 128 24 Z" />
          <line x1="35" y1="48" x2="128" y2="48" stroke="#f59e0b" />
          <line x1="35" y1="102" x2="128" y2="102" stroke="#f59e0b" />
          <line x1="128" y1="48" x2="215" y2="75" stroke="#f59e0b" />
          <line x1="128" y1="102" x2="215" y2="75" stroke="#f59e0b" />
          <circle cx="215" cy="75" r="5" fill="#ef4444" stroke="none" />
          <text x="225" y="79" fill="#ef4444" fontSize="13" fontWeight="900" stroke="none">F?</text>
        </g>
      );

    case "piano-octave":
      return (
        <g>
          {[0, 1, 2, 3, 4, 5, 6].map((i) => (
            <rect key={i} x={56 + i * 24} y="30" width="24" height="90" fill="#ffffff" stroke="#334155" strokeWidth="1.5" />
          ))}
          {[0, 1, 3, 4, 5].map((i) => (
            <rect key={i} x={72 + i * 24} y="30" width="14" height="54" fill="#111111" rx="2" />
          ))}
          <circle cx="68" cy="104" r="7" fill="#0ea5e9" />
          <text x="68" y="108" textAnchor="middle" fill="#fff" fontSize="10" fontWeight="900">?</text>
        </g>
      );

    case "crescent-waxing":
      return (
        <g>
          <rect x="75" y="16" width="130" height="118" rx="14" fill="#0f172a" />
          <circle cx="140" cy="75" r="38" fill="#fde047" />
          <circle cx="122" cy="75" r="36" fill="#0f172a" />
        </g>
      );

    case "periodic-tile":
      return (
        <g>
          <rect x="92" y="22" width="96" height="106" rx="10" fill="rgba(234,179,8,0.18)" stroke="#eab308" strokeWidth="3" />
          <text x="104" y="45" fill="#eab308" fontSize="16" fontWeight="900">79</text>
          <text x="140" y="84" textAnchor="middle" fill="currentColor" fontSize="34" fontWeight="900">Au</text>
          <text x="140" y="114" textAnchor="middle" fill="currentColor" fontSize="12" opacity="0.7">196.97</text>
        </g>
      );

    case "morse-sos":
      return (
        <g fill="currentColor" className="text-sky-500">
          {[50, 68, 86].map((x) => <circle key={x} cx={x} cy="75" r="6" />)}
          {[104, 130, 156].map((x) => <rect key={x} x={x} y="70" width="20" height="10" rx="3" />)}
          {[190, 208, 226].map((x) => <circle key={x} cx={x} cy="75" r="6" />)}
        </g>
      );

    case "benzene-ring":
      return (
        <g stroke="#10b981" strokeWidth="3" fill="none">
          <polygon points="140,26 186,52 186,98 140,124 94,98 94,52" />
          <circle cx="140" cy="75" r="24" strokeDasharray="5 4" />
        </g>
      );

    case "normal-curve":
      return (
        <g>
          <line x1="35" y1="120" x2="245" y2="120" stroke="currentColor" strokeWidth="2" />
          <path d="M40 118 C85 118 100 28 140 28 C180 28 195 118 240 118" fill="rgba(14,165,233,0.22)" stroke="#0ea5e9" strokeWidth="3" />
          <line x1="115" y1="54" x2="115" y2="120" stroke="#f59e0b" strokeDasharray="3 3" />
          <line x1="165" y1="54" x2="165" y2="120" stroke="#f59e0b" strokeDasharray="3 3" />
          <text x="140" y="92" textAnchor="middle" fill="#f59e0b" fontSize="13" fontWeight="800">±1σ</text>
        </g>
      );

    case "fibonacci-spiral":
      return (
        <g fill="none" stroke="#f59e0b" strokeWidth="2.5">
          <rect x="65" y="25" width="150" height="100" stroke="currentColor" className="text-[var(--border)]" strokeWidth="1.5" />
          <rect x="65" y="25" width="100" height="100" stroke="currentColor" className="text-[var(--border)]" strokeWidth="1.5" />
          <rect x="165" y="25" width="50" height="50" stroke="currentColor" className="text-[var(--border)]" strokeWidth="1.5" />
          <path d="M65 125 A100 100 0 0 1 165 25 A50 50 0 0 1 215 75 A30 30 0 0 1 185 105" />
        </g>
      );

    case "venn-xor":
      return (
        <g>
          <circle cx="114" cy="75" r="44" fill="rgba(14,165,233,0.45)" stroke="#0ea5e9" strokeWidth="2.5" />
          <circle cx="166" cy="75" r="44" fill="rgba(14,165,233,0.45)" stroke="#0ea5e9" strokeWidth="2.5" />
          <path d="M140 39 A44 44 0 0 0 140 111 A44 44 0 0 0 140 39 Z" fill="var(--bg)" />
          <text x="90" y="79" fill="currentColor" fontWeight="800" fontSize="14">A</text>
          <text x="184" y="79" fill="currentColor" fontWeight="800" fontSize="14">B</text>
        </g>
      );

    case "konigsberg-bridges":
      return (
        <g>
          <ellipse cx="140" cy="75" rx="34" ry="18" fill="#22c55e" opacity="0.35" stroke="#22c55e" strokeWidth="2" />
          <ellipse cx="220" cy="75" rx="22" ry="30" fill="#22c55e" opacity="0.35" stroke="#22c55e" strokeWidth="2" />
          <rect x="45" y="16" width="180" height="20" rx="8" fill="#22c55e" opacity="0.35" stroke="#22c55e" strokeWidth="2" />
          <rect x="45" y="114" width="180" height="20" rx="8" fill="#22c55e" opacity="0.35" stroke="#22c55e" strokeWidth="2" />
          {[
            [125, 36, 125, 57], [155, 36, 155, 57],
            [125, 93, 125, 114], [155, 93, 155, 114],
            [174, 75, 198, 75], [210, 36, 210, 45], [210, 105, 210, 114],
          ].map(([x1, y1, x2, y2], i) => (
            <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#f59e0b" strokeWidth="5" />
          ))}
        </g>
      );

    /* Crisp generalized thematic visual scenes for remaining scientific/court/geometric keys */
    default:
      return (
        <g stroke="#0ea5e9" strokeWidth="2.5" fill="rgba(14,165,233,0.12)">
          <circle cx="140" cy="75" r="46" />
          <polygon points="140,36 174,98 106,98" fill="rgba(139,92,246,0.22)" stroke="#8b5cf6" />
          <circle cx="140" cy="75" r="8" fill="#f59e0b" stroke="none" />
          <text
            x="140"
            y="138"
            textAnchor="middle"
            fill="currentColor"
            className="text-[var(--muted)] font-mono-tabular uppercase"
            fontSize="10"
            stroke="none"
          >
            VISUAL DIAGRAM
          </text>
        </g>
      );
  }
}

export function PictureQuizVisual({ visual }: { visual: TriviaVisualSpec }) {
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.25 }}
      data-testid="trivia-picture-visual"
      className="mx-auto w-full max-w-md rounded-2xl border border-violet-500/30 bg-[var(--bg)]/90 p-3 flex flex-col items-center justify-center shadow-inner"
    >
      <svg viewBox="0 0 280 150" className="w-full max-h-44" role="img" aria-label="Picture Quiz illustration">
        <VisualArtwork spec={visual} />
      </svg>
    </motion.div>
  );
}
