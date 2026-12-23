import { z } from "zod";

export type SettingOption = {
  value: string;
  label: string;
  group?: string;
};

export type GameSettingField =
  | {
      key: string;
      label: string;
      type: "boolean";
      description?: string;
    }
  | {
      key: string;
      label: string;
      type: "number";
      min: number;
      max: number;
      step?: number;
      unit?: string;
      description?: string;
    }
  | {
      key: string;
      label: string;
      type: "select";
      options: SettingOption[];
      description?: string;
    }
  | {
      key: string;
      label: string;
      type: "multiselect";
      options: SettingOption[];
      minSelected?: number;
      searchable?: boolean;
      description?: string;
    };

export interface HowToPlayInfo {
  summary: string;
  steps: string[];
}

export interface GameMeta {
  id: string;
  name: string;
  description: string;
  minPlayers: number;
  maxPlayers: number;
  soloAllowed: boolean;
  howToPlay: HowToPlayInfo;
  settingsSchema: GameSettingField[];
  defaultSettings: Record<string, unknown>;
  implemented?: boolean;
}

export interface RoomPlayer {
  id: string;
  nickname: string;
  initials: string;
  avatarId?: string;
  isHost: boolean;
  connected: boolean;
  ready: boolean;
  spectator: boolean;
  joinedAt: number;
  disconnectedAt: number | null;
}

export interface SessionScoreEntry {
  playerId: string;
  nickname: string;
  totalPoints: number;
  wins: number;
}

export interface AwardEntry {
  title: string;
  playerId: string;
  playerName: string;
  detail: string;
}

export interface GameRankingEntry {
  playerId: string;
  nickname: string;
  score: number;
  rank: number;
  isWinner: boolean;
  stats?: string;
}

export interface GameResultSummary {
  gameId: string;
  rankings: GameRankingEntry[];
  awards: AwardEntry[];
  summaryNote?: string;
  details?: unknown;
}

export interface ChatMessage {
  id: string;
  playerId: string;
  nickname: string;
  text: string;
  timestamp: number;
}

export interface ReactionBurst {
  id: string;
  playerId: string;
  nickname: string;
  emoji: string;
  timestamp: number;
}

export type RoomStatus = "LOBBY" | "PLAYING" | "RESULTS";

export interface RoomSnapshot {
  code: string;
  status: RoomStatus;
  selectedGameId: string;
  settings: Record<string, unknown>;
  players: RoomPlayer[];
  selfId: string;
  sessionScores: SessionScoreEntry[];
  gameView: unknown | null;
  lastResult: GameResultSummary | null;
  availableGames: GameMeta[];
  chat: ChatMessage[];
  hostTransferDeadline: number | null;
}

export interface AboutInfo {
  name: string;
  tagline: string;
  bio: string;
  photo: string;
  github: string;
  linkedin: string;
  email: string;
}

/**
 * Planned catalog entries shown on Home while upcoming milestones are built.
 * Once a game module registers on the server & client, its live GameMeta overrides this entry.
 */
export const PLANNED_GAME_CATALOG: GameMeta[] = [
  {
    id: "imposter",
    name: "Imposter",
    description: "Give one-word clues, spot the faker, and vote them out.",
    minPlayers: 3,
    maxPlayers: 12,
    soloAllowed: false,
    howToPlay: {
      summary: "Social deduction word game.",
      steps: [
        "Set up: three or more players join and the host hits Start.",
        "Deal: everyone gets the same secret word except the imposter, who gets nothing or just a hint.",
        "Clues: go round the circle, each saying one word about the secret word, for two to four passes; blend in if you are the imposter.",
        "Discuss: talk about whose clue felt off; the imposter argues too.",
        "Vote: everyone points at who they think the imposter is. Catch the imposter and the crew wins; if the imposter is caught but guesses the word, the imposter wins instead.",
      ],
    },
    settingsSchema: [],
    defaultSettings: {},
    implemented: false,
  },
  {
    id: "word-chain",
    name: "Word Chain",
    description: "Chain words starting with the previous word's last letter.",
    minPlayers: 2,
    maxPlayers: 12,
    soloAllowed: false,
    howToPlay: {
      summary: "Fast-paced word chaining under a ticking clock.",
      steps: ["Play a valid word before your timer runs out."],
    },
    settingsSchema: [],
    defaultSettings: {},
    implemented: false,
  },
  {
    id: "stopwatch",
    name: "Stopwatch Challenge",
    description: "Stop a hidden clock right on the target time.",
    minPlayers: 1,
    maxPlayers: 12,
    soloAllowed: true,
    howToPlay: {
      summary: "Test your internal clock across 8+ modes.",
      steps: ["Start the hidden stopwatch and stop as close to the target as possible."],
    },
    settingsSchema: [],
    defaultSettings: {},
    implemented: false,
  },
  {
    id: "trivia-blitz",
    name: "Trivia Blitz",
    description: "Race the clock on world and India multiple-choice trivia.",
    minPlayers: 1,
    maxPlayers: 12,
    soloAllowed: true,
    howToPlay: {
      summary:
        "All players see the same question simultaneously. Lock in the right answer quickly for up to +50 speed bonus points!",
      steps: [
        "Each round opens with a 2-second category & difficulty intro.",
        "Pick one of the four shuffled options (A–D or keys 1–4) and hit Lock Answer (or double-tap / press Enter).",
        "Correct answers earn 100 base points plus up to 50 speed bonus points. Optional 50:50 lifeline eliminates two wrong options once per game.",
      ],
    },
    settingsSchema: [],
    defaultSettings: {},
    implemented: true,
  },
  {
    id: "guess-the-logo",
    name: "Guess the Logo",
    description: "Identify obscured global and Indian brand logos before they clear up.",
    minPlayers: 1,
    maxPlayers: 12,
    soloAllowed: true,
    howToPlay: {
      summary:
        "Each round reveals an obscured famous brand logo that clears over time. Answer early while heavily obscured for maximum speed bonus!",
      steps: [
        "Logos appear blurred, pixelated, zoomed in, or masked through a shrinking spotlight and gradually sharpen across the timer.",
        "In Multiple Choice mode, tap one of the 4 same-category brand options (or press 1–4). In Typed mode, type the brand name with up to 3 attempts.",
        "Use optional hints: Category (-15), Word Pattern (-15), First Letter (-25), or Clear 1 Step (-25). Correct score = max(20, 100 - hints) + up to +50 speed bonus.",
      ],
    },
    settingsSchema: [],
    defaultSettings: {},
    implemented: true,
  },
  {
    id: "emoji-decoder",
    name: "Emoji Decoder",
    description: "Decode movies, Bollywood, songs, idioms, places, and food from emoji.",
    minPlayers: 1,
    maxPlayers: 12,
    soloAllowed: true,
    howToPlay: {
      summary:
        "Crack the emoji sequence before time runs out! You have unlimited guesses, and solving faster earns higher points plus a +25 first-solver bonus.",
      steps: [
        "Look at the large emoji clue, the category badge, and the blank word pattern (e.g. _ _ _ · _ _ _ _).",
        "Type your guess anytime — close guesses flash 'So close!' without revealing the answer.",
        "Optional hints: Show First Letters of each word (-30%) or Reveal an Emoji Meaning (-20%). First solver each round gets +25 bonus points!",
      ],
    },
    settingsSchema: [],
    defaultSettings: {},
    implemented: true,
  },
  {
    id: "flag-frenzy",
    name: "Flag Frenzy",
    description: "Name national flags fast, dodge lookalikes, and multiply your streak.",
    minPlayers: 1,
    maxPlayers: 12,
    soloAllowed: true,
    howToPlay: {
      summary:
        "Identify each 4:3 national flag before time runs out. Consecutive correct answers build a streak multiplier up to ×3 plus speed bonuses!",
      steps: [
        "On Easy, Medium, and Hard tiers, tap one of 4 country names (or keys 1–4) to lock your answer immediately. Expert rounds require typing the country name (aliases like USA, UK, UAE accepted).",
        "Wrong answers or timeouts reset your streak to 0. Easy & Medium never mix near-identical flags; Hard mixes deliberate lookalikes (e.g. Chad vs Romania, Monaco vs Indonesia).",
        "Scoring: 100 × streak multiplier (×1 for 1–2, ×1.5 for 3–4, ×2 for 5–9, ×3 for 10+) plus up to +20 speed bonus!",
      ],
    },
    settingsSchema: [],
    defaultSettings: {},
    implemented: true,
  },
  {
    id: "geo-detective",
    name: "Geo Detective",
    description: "Country clues, world capitals, Wikimedia landmarks, and map pins.",
    minPlayers: 1,
    maxPlayers: 12,
    soloAllowed: true,
    howToPlay: {
      summary:
        "Master four simultaneous geography challenges on an offline d3-geo Natural Earth world map!",
      steps: [
        "Country Clues: 5 progressive clues reveal hardest-first every 6s (or tap Next Clue privately). Guess earlier for 100 / 80 / 60 / 40 / 20 points!",
        "Capital City & Landmark: Pick the capital of the highlighted country or identify famous Wikimedia landmarks (+25 optional country bonus).",
        "Pin the Location: Pan/zoom the world map and drop your pin near the named place or coordinates — scored out of 1000 via Haversine distance!",
      ],
    },
    settingsSchema: [],
    defaultSettings: {},
    implemented: false,
  },
  {
    id: "spot-the-difference",
    name: "Spot the Difference",
    description: "Find hidden object changes across real Spot the Difference scenes.",
    minPlayers: 1,
    maxPlayers: 12,
    soloAllowed: true,
    howToPlay: {
      summary: "Co-op or race to spot every hidden visual tweak between side-by-side scenes.",
      steps: [
        "Compare the Original scene (left) with the Changed scene (right) — look for missing, added, moved, resized, flipped, recolored, or swapped objects.",
        "Tap directly on a difference on either picture. Use Zoom (2x) on phones or tight clusters.",
        "Co-op mode shares one board & timer (wrong tap -5s, hint -10s). Race mode awards +100 + speed bonus to the first finder of each difference (wrong tap -25 pts & 2s lockout).",
      ],
    },
    settingsSchema: [],
    defaultSettings: {},
    implemented: true,
  },
  {
    id: "higher-or-lower",
    name: "Higher or Lower",
    description: "Compare real-world stats and survive the streak.",
    minPlayers: 1,
    maxPlayers: 12,
    soloAllowed: true,
    howToPlay: {
      summary: "You see Item A's factual stat and Item B with its value hidden. Guess whether B is Higher or Lower!",
      steps: [
        "Survival (default): Everyone plays the same sequence together. One wrong guess or timeout eliminates you — last survivor wins!",
        "Score Attack: Fixed number of comparisons with streak multipliers (×1 for 1–2, ×1.5 for 3–4, ×2 for 5+) plus speed bonuses.",
        "Solo Endless: Beat your personal streak record stored locally on your device.",
      ],
    },
    settingsSchema: [],
    defaultSettings: {},
    implemented: true,
  },
  {
    id: "business-cities",
    name: "Business",
    description: "Fast real-estate board game with cities, buildings, auctions, and Lucky cards.",
    minPlayers: 1,
    maxPlayers: 4,
    soloAllowed: true,
    howToPlay: {
      summary:
        "Roll, buy cities & public hubs, build evenly up to hotels, trade via Auction, and reach the net worth goal first.",
      steps: [
        "Roll 1 die (rolling a 6 gives another roll!). Pass or land on Start for +$200 salary.",
        "Own all cities in a color block to double rent and unlock even building (1–4 houses, then a Hotel for x18 rent!).",
        "Draw combined Chance + Community Chest cards on ?, trade properties at Auction (+$100 bonus to both), and avoid bankruptcy below -$500 cash or $0 net worth.",
      ],
    },
    settingsSchema: [],
    defaultSettings: {},
    implemented: true,
  },
  {
    id: "dots-and-boxes",
    name: "Dots & Boxes",
    description: "Connect dots, chain box captures for extra turns, and battle 2–8 friends.",
    minPlayers: 2,
    maxPlayers: 8,
    soloAllowed: false,
    howToPlay: {
      summary:
        "Take turns drawing horizontal or vertical lines between adjacent dots. Complete the 4th side of any box to capture it and earn another turn!",
      steps: [
        "Host picks 2–8 players, board size (4×4 up to 9×9), starting player order, and optional turn timer.",
        "On your turn, tap any dashed gap between two dots to claim that line in your unique colour.",
        "Closing 1 or 2 boxes on a move captures them for your score and grants an immediate extra turn! Highest box count wins (ties shared cleanly).",
      ],
    },
    settingsSchema: [],
    defaultSettings: {},
    implemented: true,
  },
  {
    id: "football",
    name: "Football",
    description: "Top-down 2v2 or 4-way arena football with physics, bots, and power-ups.",
    minPlayers: 1,
    maxPlayers: 4,
    soloAllowed: true,
    howToPlay: {
      summary:
        "Kick the ball into opponent nets! Play 2v2 team matches or 1v1v1v1 free-for-all across 4-side or corner arenas.",
      steps: [
        "Move with WASD (or the on-screen touch joystick on mobile). Hold Space (or Kick) to charge shot power and release to shoot.",
        "Press Shift or Q (or tap Power) to activate collected power-ups: Powerful Strike, Speed Boost, Magnet Foot, Freeze Blast, or Wall Breaker.",
        "Score the most goals before time runs out or hit the goal target first to win!",
      ],
    },
    settingsSchema: [],
    defaultSettings: {},
    implemented: true,
  },
  {
    id: "carrom",
    name: "Carrom",
    description: "Realistic 1–4 player Carrom board with carved wooden pieces, authentic acoustics, and AI.",
    minPlayers: 1,
    maxPlayers: 4,
    soloAllowed: true,
    howToPlay: {
      summary:
        "Slide the striker along the baseline, pull back like a slingshot to aim and set power, and pocket all 9 of your coins plus the Queen!",
      steps: [
        "Slide along the bottom baseline to position your striker before each shot.",
        "Drag back on the striker to aim with the bounce-preview line and release to shoot.",
        "Pocket your own coins (+1) to keep your turn; pocket the red Queen (+3) on the same shot as an own coin to claim it.",
      ],
    },
    settingsSchema: [],
    defaultSettings: {},
    implemented: true,
  },
  {
    id: "tennis",
    name: "Blue Ball Tennis",
    description: "3D WebGL tennis with webcam blue-object tracking, keyboard controls, bot & 1v1 online.",
    minPlayers: 1,
    maxPlayers: 2,
    soloAllowed: true,
    howToPlay: {
      summary:
        "Rally and win a 6-game tennis set! Move with your webcam blue object or A/D keys, aim with W/S or click, and swing with Space or tap.",
      steps: [
        "Hold a blue object in front of your webcam (or check Keyboard Only) to position your player along the baseline.",
        "Aim deeper/shorter with W/S or click/tap directly on the far court; press Q to switch between Flat and Topspin shots.",
        "Press Space, Enter, or click/tap to serve or return the ball!",
      ],
    },
    settingsSchema: [],
    defaultSettings: {},
    implemented: true,
  },
  {
    id: "tower-siege",
    name: "Tower Siege",
    description:
      "Build protective 2D pixel-art block fortresses, then fire 6 physics-driven siege weapons to knock out your opponent!",
    minPlayers: 1,
    maxPlayers: 2,
    soloAllowed: true,
    howToPlay: {
      summary:
        "Build a protective tower around your character using Wood, Stone, Concrete, Brick, Steel, and Glass blocks, then blast through your opponent's fortress in Combat Phase.",
      steps: [
        "Build Phase: Left-click/tap to snap blocks onto your side of the grid, right-click to remove, press R to rotate, and click Finished Building when ready.",
        "Combat Phase: Select from 6 weapons (keys 1-6), aim from your character with mouse or touch drag, and fire!",
        "Win by knocking out the enemy character (0 HP) or having more HP when the combat timer expires.",
      ],
    },
    settingsSchema: [
      {
        key: "buildDurationSec",
        label: "Build Timer (sec)",
        type: "select",
        options: [
          { label: "30s (Blitz)", value: "30" },
          { label: "60s (Fast)", value: "60" },
          { label: "90s (Standard)", value: "90" },
          { label: "150s (Long)", value: "150" },
          { label: "300s (Architect)", value: "300" },
        ],
      },
      {
        key: "combatDurationSec",
        label: "Combat Timer (sec)",
        type: "select",
        options: [
          { label: "60s", value: "60" },
          { label: "120s (Standard)", value: "120" },
          { label: "180s", value: "180" },
          { label: "300s", value: "300" },
        ],
      },
      {
        key: "turnMode",
        label: "Combat Turn Structure",
        type: "select",
        options: [
          { label: "Simultaneous Fire (Cooldowns)", value: "simultaneous" },
          { label: "Alternating Turns", value: "alternating" },
        ],
      },
      {
        key: "inventoryScale",
        label: "Block Inventory",
        type: "select",
        options: [
          { label: "Scarce (0.7x)", value: "scarce" },
          { label: "Standard (1x)", value: "standard" },
          { label: "Generous (1.5x)", value: "generous" },
        ],
      },
      {
        key: "movementMode",
        label: "Character Movement",
        type: "select",
        options: [
          { label: "Build & Combat (Default)", value: "both" },
          { label: "Build Phase Only", value: "build_only" },
          { label: "Disabled (Stationary)", value: "off" },
        ],
      },
    ],
    defaultSettings: {
      buildDurationSec: "90",
      combatDurationSec: "120",
      turnMode: "simultaneous",
      inventoryScale: "standard",
      movementMode: "both",
    },
    implemented: true,
  },
];

export const GameSettingsSchemaValidator = z.record(z.unknown());
