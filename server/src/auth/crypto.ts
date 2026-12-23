import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { Request, Response } from "express";

export const USER_COOKIE_NAME = "ragnarok_session";
export const ADMIN_COOKIE_NAME = "ragnarok_admin";
export const CSRF_COOKIE_NAME = "ragnarok_csrf";
export const OAUTH_TEMP_COOKIE = "ragnarok_oauth";

export function sha256WithSecret(value: string, secret: string): string {
  return createHmac("sha256", secret).update(value).digest("hex");
}

export function generateOpaqueToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

export function generate6DigitCode(): string {
  const num = randomBytes(4).readUInt32BE(0) % 1_000_000;
  return String(num).padStart(6, "0");
}

export function safeEqualHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export function maskIp(rawIp: string | undefined): string {
  if (!rawIp) return "0.0.0.xxx";
  const ip = rawIp.split(",")[0]!.trim().replace(/^::ffff:/, "");
  if (ip.includes(".")) {
    const parts = ip.split(".");
    if (parts.length === 4) return `${parts[0]}.${parts[1]}.${parts[2]}.xxx`;
  }
  if (ip.includes(":")) {
    const parts = ip.split(":");
    return `${parts.slice(0, 3).join(":")}::xxxx`;
  }
  return "masked";
}

export function getClientIp(req: Request): string {
  const fwd = req.headers["x-forwarded-for"];
  if (typeof fwd === "string" && fwd.length > 0) {
    return fwd.split(",")[0]!.trim();
  }
  return req.socket?.remoteAddress || "127.0.0.1";
}

export function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie;
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  }
  return out;
}

export function setCookie(
  res: Response,
  name: string,
  value: string,
  opts: { maxAgeSec: number; httpOnly: boolean; sameSite: "lax" | "strict"; secure: boolean }
) {
  res.cookie(name, value, {
    maxAge: opts.maxAgeSec * 1000,
    httpOnly: opts.httpOnly,
    sameSite: opts.sameSite,
    secure: opts.secure,
    path: "/",
  });
}

export function clearCookie(res: Response, name: string, secure: boolean, sameSite: "lax" | "strict" = "lax") {
  res.clearCookie(name, { path: "/", secure, sameSite });
}

export function pkceChallengeFromVerifier(verifier: string): string {
  return createHash("sha256").update(verifier).digest("base64url");
}

export function signPayload(payload: object, secret: string): string {
  const json = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = sha256WithSecret(json, secret);
  return `${json}.${sig}`;
}

export function verifySignedPayload<T>(token: string, secret: string): T | null {
  const dot = token.indexOf(".");
  if (dot <= 0) return null;
  const json = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const expected = sha256WithSecret(json, secret);
  if (!safeEqualHex(sig, expected)) return null;
  try {
    return JSON.parse(Buffer.from(json, "base64url").toString("utf8")) as T;
  } catch {
    return null;
  }
}
