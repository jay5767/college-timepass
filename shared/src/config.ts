export const SITE_CONFIG = {
  name: "RAGNAROK",
  tagline: "The Realm of Rivals — Instant multiplayer party games, zero sign-up.",
  footerCredit: "Built by Ashutosh Pandey",
  maxPlayersPerRoom: 12,
  roomTtlMs: 60 * 60 * 1000, // 1 hour idle TTL
  hostTransferDelayMs: 30 * 1000, // 30s disconnected host auto-transfer
  roomCodeAlphabet: "23456789ABCDEFGHJKMNPQRSTUVWXYZ",
  roomCodeLength: 5,
  nicknameMinLength: 2,
  nicknameMaxLength: 16,
  maxChatLength: 200,
  chatCooldownMs: 1000,
  eventRateLimitPerSec: 15,
} as const;

/** Feature flag freezing UI scope to verified milestones only. */
export const FEATURE_FLAGS = {
  enabledGameIds: [
    "imposter",
    "word-chain",
    "stopwatch",
    "trivia-blitz",
    "guess-the-logo",
    "emoji-decoder",
    "flag-frenzy",
    "spot-the-difference",
    "higher-or-lower",
    "business-cities",
    "dots-and-boxes",
    "football",
    "carrom",
    "tennis",
  ] as readonly string[],
} as const;

export const ALLOWED_REACTIONS = [
  "Sus",
  "Agree",
  "Same",
  "Not me",
  "Nice",
  "GG",
  "LUL",
  "Loser",
  "Clutch",
  "RIP",
  "Cap",
  "GOAT",
  "Cooked",
  "W",
  "L",
  "hahahha",
  "looserr",
  "cmon bruh",
  "stupid",
] as const;
export type AllowedReaction = (typeof ALLOWED_REACTIONS)[number];
