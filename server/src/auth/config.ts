import { randomBytes } from "node:crypto";

export interface AuthConfig {
  environment: string;
  isProd: boolean;
  sessionSecret: string;
  adminPasswordHash: string;
  adminPath: string;
  resendApiKey: string;
  resendFrom: string;
  googleClientId: string;
  googleClientSecret: string;
  githubClientId: string;
  githubClientSecret: string;
  allowedOrigins: string[];
}

const EPHEMERAL_SECRET = randomBytes(32).toString("hex");
const EPHEMERAL_ADMIN_PATH = `ops-${randomBytes(5).toString("hex")}`;

export function getAuthConfig(): AuthConfig {
  const env = (process.env.ENVIRONMENT || process.env.NODE_ENV || "development").trim();
  const isProd = env === "production";
  const allowedRaw = process.env.ALLOWED_ORIGINS || "";
  return {
    environment: env,
    isProd,
    sessionSecret: process.env.SESSION_SECRET?.trim() || EPHEMERAL_SECRET,
    adminPasswordHash: process.env.ADMIN_PASSWORD_HASH?.trim() || "",
    adminPath: (process.env.ADMIN_PATH?.trim() || EPHEMERAL_ADMIN_PATH).replace(/^\/+/, ""),
    resendApiKey: (process.env.RESEND_API_KEY || "").replace(/\s+/g, ""),
    resendFrom: process.env.RESEND_FROM?.trim() || "Ragnarok <onboarding@resend.dev>",
    googleClientId: (process.env.GOOGLE_CLIENT_ID || "")
      .replace(/\s+/g, "")
      .replace(/^(\d{12})(?!-)([a-z0-9]+)/i, "$1-$2"),
    googleClientSecret: (process.env.GOOGLE_CLIENT_SECRET || "").replace(/\s+/g, ""),
    githubClientId: (process.env.GITHUB_CLIENT_ID || "").replace(/\s+/g, ""),
    githubClientSecret: (process.env.GITHUB_CLIENT_SECRET || "").replace(/\s+/g, ""),
    allowedOrigins: allowedRaw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  };
}

/** Progress & level rules in one config file (Part 5). */
export const LEVEL_RULES = {
  matchesPerLevel: 5,
  maxLevel: 100,
  calculateLevel(matchesPlayed: number): { level: number; currentXp: number; nextLevelXp: number } {
    const level = Math.min(this.maxLevel, Math.floor(matchesPlayed / this.matchesPerLevel) + 1);
    const currentXp = matchesPlayed % this.matchesPerLevel;
    return { level, currentXp, nextLevelXp: this.matchesPerLevel };
  },
} as const;

export const BUILTIN_PIXEL_AVATARS = Array.from({ length: 16 }, (_, i) => `pixel-${i + 1}`);
