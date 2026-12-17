import { SITE_CONFIG } from "./config.js";

const PROFANITY_BLOCKLIST = new Set([
  "fuck",
  "shit",
  "bitch",
  "asshole",
  "bastard",
  "dick",
  "cunt",
  "whore",
  "slut",
  "nigger",
  "faggot",
  "retard",
  "porn",
  "nazi",
  "chutiya",
  "madarchod",
  "bhenchod",
  "bhosdike",
  "randi",
  "gaandu",
]);

/** Generates a 5-character room code without ambiguous characters (0/O, 1/I/L). */
export function generateRoomCode(existingCodes?: Set<string>): string {
  const { roomCodeAlphabet, roomCodeLength } = SITE_CONFIG;
  for (let attempt = 0; attempt < 200; attempt++) {
    let code = "";
    for (let i = 0; i < roomCodeLength; i++) {
      const idx = Math.floor(Math.random() * roomCodeAlphabet.length);
      code += roomCodeAlphabet[idx];
    }
    if (!existingCodes || !existingCodes.has(code)) {
      return code;
    }
  }
  throw new Error("Unable to allocate unique room code");
}

export function isValidRoomCode(code: string): boolean {
  const upper = code.trim().toUpperCase();
  if (upper.length !== SITE_CONFIG.roomCodeLength) return false;
  for (const ch of upper) {
    if (!SITE_CONFIG.roomCodeAlphabet.includes(ch)) return false;
  }
  return true;
}

export function normalizeRoomCode(code: string): string {
  return code.trim().toUpperCase();
}

/** Extracts a 5-character room code from either a raw code or a full invite URL (/r/CODE). */
export function extractRoomCode(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const linkMatch = trimmed.match(/\/r\/([A-Za-z0-9]{5})(?:[/?#]|$)/i);
  if (linkMatch) {
    const candidate = linkMatch[1].toUpperCase();
    return isValidRoomCode(candidate) ? candidate : null;
  }
  const upper = trimmed.toUpperCase();
  if (isValidRoomCode(upper)) return upper;
  return null;
}

export function containsProfanity(text: string): boolean {
  const collapsed = text
    .toLowerCase()
    .replace(/[^a-z0-9]/g, " ")
    .trim();
  const tokens = collapsed.split(/\s+/);
  for (const token of tokens) {
    if (PROFANITY_BLOCKLIST.has(token)) return true;
  }
  const joined = tokens.join("");
  for (const bad of PROFANITY_BLOCKLIST) {
    if (bad.length >= 4 && joined.includes(bad)) return true;
  }
  return false;
}

export function sanitizeNickname(
  raw: string
): { ok: true; nickname: string } | { ok: false; error: string } {
  const cleaned = raw.trim().replace(/\s+/g, " ");
  if (cleaned.length < SITE_CONFIG.nicknameMinLength) {
    return {
      ok: false,
      error: `Nickname must be at least ${SITE_CONFIG.nicknameMinLength} characters.`,
    };
  }
  if (cleaned.length > SITE_CONFIG.nicknameMaxLength) {
    return {
      ok: false,
      error: `Nickname cannot exceed ${SITE_CONFIG.nicknameMaxLength} characters.`,
    };
  }
  if (containsProfanity(cleaned)) {
    return { ok: false, error: "Please choose a friendlier nickname." };
  }
  return { ok: true, nickname: cleaned };
}

/** Appends " 2", " 3", etc. if nickname already exists (case-insensitive), keeping within 16 chars. */
export function makeUniqueNickname(base: string, existingNames: string[]): string {
  const lowerExisting = new Set(existingNames.map((n) => n.toLowerCase()));
  if (!lowerExisting.has(base.toLowerCase())) {
    return base;
  }
  let suffixNum = 2;
  while (suffixNum < 100) {
    const suffix = ` ${suffixNum}`;
    const maxBaseLen = SITE_CONFIG.nicknameMaxLength - suffix.length;
    const candidate = `${base.slice(0, maxBaseLen).trimEnd()}${suffix}`;
    if (!lowerExisting.has(candidate.toLowerCase())) {
      return candidate;
    }
    suffixNum++;
  }
  return `${base.slice(0, 10)} ${Date.now().toString().slice(-4)}`;
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function normalizeText(input: string): string {
  return input
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['’`]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[n];
}
