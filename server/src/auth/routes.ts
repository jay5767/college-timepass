import bcrypt from "bcryptjs";
import express, { type NextFunction, type Request, type Response, type Router } from "express";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { z } from "zod";
import { AVATAR_CATALOG } from "@ctp/shared";
import type { IDataStore, UserRecord } from "../db/types.js";
import { emitAdminUpdate } from "../admin/events.js";
import { BUILTIN_PIXEL_AVATARS, LEVEL_RULES, type AuthConfig } from "./config.js";
import {
  ADMIN_COOKIE_NAME,
  CSRF_COOKIE_NAME,
  OAUTH_TEMP_COOKIE,
  USER_COOKIE_NAME,
  clearCookie,
  generate6DigitCode,
  generateOpaqueToken,
  getClientIp,
  maskIp,
  parseCookies,
  pkceChallengeFromVerifier,
  safeEqualHex,
  setCookie,
  sha256WithSecret,
  signPayload,
  verifySignedPayload,
} from "./crypto.js";
import { sendLoginCodeEmail } from "./mailer.js";

const GOOGLE_JWKS = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));

const emailSendSchema = z.object({ email: z.string().trim().email().max(254) }).strict();
const emailVerifySchema = z
  .object({
    email: z.string().trim().email().max(254),
    code: z.string().trim().regex(/^\d{6}$/),
  })
  .strict();

const adminLoginSchema = z.object({ password: z.string().min(1).max(200) }).strict();

const profileUpdateSchema = z
  .object({
    displayName: z
      .string()
      .trim()
      .min(2)
      .max(16)
      .regex(/^[a-zA-Z0-9 ]+$/)
      .optional(),
    avatarKey: z.string().trim().max(1_400_000).optional(),
  })
  .strict();

const unlinkSchema = z.object({ method: z.enum(["email", "google", "github"]) }).strict();

const feedbackSchema = z
  .object({
    category: z.enum(["Bug", "Idea", "Game request", "Other"]),
    message: z.string().trim().min(10).max(1000),
    contactEmail: z.string().trim().email().max(254).optional().or(z.literal("")),
    displayName: z.string().trim().max(32).optional().or(z.literal("")),
    website: z.string().max(200).optional(), // honeypot
  })
  .strict();

export interface AdminCookiePayload {
  role: "admin";
  exp: number;
  sid: string;
}

export async function resolveUserFromRequest(
  req: Request,
  store: IDataStore,
  cfg: AuthConfig
): Promise<UserRecord | null> {
  const cookies = parseCookies(req);
  const rawToken = cookies[USER_COOKIE_NAME];
  if (!rawToken) return null;
  const tokenHash = sha256WithSecret(rawToken, cfg.sessionSecret);
  const session = await store.getSessionByTokenHash(tokenHash);
  if (!session) return null;
  const user = await store.getUserById(session.userId);
  if (!user || user.isDisabled) return null;
  return user;
}

export function verifyAdminFromRequest(req: Request, cfg: AuthConfig): AdminCookiePayload | null {
  const cookies = parseCookies(req);
  const raw = cookies[ADMIN_COOKIE_NAME];
  if (!raw) return null;
  const payload = verifySignedPayload<AdminCookiePayload>(raw, cfg.sessionSecret);
  if (!payload || payload.role !== "admin" || payload.exp <= Date.now()) return null;
  return payload;
}

export function requireCsrf(req: Request, res: Response, next: NextFunction) {
  const cookies = parseCookies(req);
  const cookieToken = cookies[CSRF_COOKIE_NAME];
  const headerToken = req.headers["x-csrf-token"];
  if (
    !cookieToken ||
    typeof headerToken !== "string" ||
    !safeEqualHex(cookieToken, headerToken)
  ) {
    res.status(403).json({ ok: false, error: "Invalid security token." });
    return;
  }
  next();
}

function issueCsrfCookie(req: Request, res: Response, cfg: AuthConfig): string {
  const cookies = parseCookies(req);
  let token = cookies[CSRF_COOKIE_NAME];
  if (!token || token.length < 16) {
    token = generateOpaqueToken(24);
    setCookie(res, CSRF_COOKIE_NAME, token, {
      maxAgeSec: 30 * 24 * 3600,
      httpOnly: false,
      sameSite: "lax",
      secure: cfg.isProd,
    });
  }
  return token;
}

async function createUserSession(
  res: Response,
  store: IDataStore,
  cfg: AuthConfig,
  userId: string
) {
  const rawToken = generateOpaqueToken(32);
  const tokenHash = sha256WithSecret(rawToken, cfg.sessionSecret);
  const expiresAt = new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString();
  await store.createSession(userId, tokenHash, expiresAt);
  await store.updateUser(userId, { lastSeenAt: new Date().toISOString() });
  setCookie(res, USER_COOKIE_NAME, rawToken, {
    maxAgeSec: 30 * 24 * 3600,
    httpOnly: true,
    sameSite: "lax",
    secure: cfg.isProd,
  });
}

function publicUserDto(user: UserRecord) {
  return {
    id: user.id,
    playerId: user.playerId,
    displayName: user.displayName,
    avatarKey: user.avatarKey,
    linkedMethods: {
      email: Boolean(user.email),
      google: Boolean(user.googleSub),
      github: Boolean(user.githubId),
    },
    createdAt: user.createdAt,
  };
}

export function createAuthRouter(deps: {
  store: IDataStore;
  getConfig: () => AuthConfig;
  sendCodeFn?: typeof sendLoginCodeEmail;
}): Router {
  const router = express.Router();
  const { store, getConfig } = deps;
  const sendCode = deps.sendCodeFn ?? sendLoginCodeEmail;

  router.get("/api/auth/me", async (req, res) => {
    const cfg = getConfig();
    const csrfToken = issueCsrfCookie(req, res, cfg);
    const user = await resolveUserFromRequest(req, store, cfg);
    res.json({
      user: user ? publicUserDto(user) : null,
      csrfToken,
      providers: {
        email: true,
        google: Boolean(cfg.googleClientId && cfg.googleClientSecret),
        github: Boolean(cfg.githubClientId && cfg.githubClientSecret),
      },
    });
  });

  // A. EMAIL CODE (passwordless)
  router.post("/api/auth/email/send", requireCsrf, async (req, res) => {
    const cfg = getConfig();
    const ip = getClientIp(req);
    const ipMasked = maskIp(ip);

    const parsed = emailSendSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: "Please enter a valid email address." });
      return;
    }
    const email = parsed.data.email.toLowerCase();
    const emailHash = sha256WithSecret(email, cfg.sessionSecret);

    const ipLim = await store.checkAndIncrementRateLimit(`email:ip:${ip}`, 20, 3600_000);
    const emLim = await store.checkAndIncrementRateLimit(`email:addr:${emailHash}`, 5, 3600_000);
    if (!ipLim.allowed || !emLim.allowed) {
      await store.recordLoginEvent({ method: "email", result: "blocked", emailHash, ipMasked, reason: "Rate limit" });
      res.status(429).json({ ok: false, error: "Too many requests. Please wait before trying again." });
      return;
    }

    const code = generate6DigitCode();
    const codeHash = sha256WithSecret(`${email}:${code}`, cfg.sessionSecret);
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
    await store.createLoginCode(email, codeHash, expiresAt);

    const sent = await sendCode({ apiKey: cfg.resendApiKey, from: cfg.resendFrom, to: email, code });
    await store.recordLoginEvent({
      method: "email",
      result: sent.ok ? "requested" : "failed",
      emailHash,
      ipMasked,
      reason: sent.ok ? "" : "Delivery error",
    });

    if (!sent.ok) {
      res.status(500).json({ ok: false, error: sent.error || "Could not send verification code. Please try again." });
      return;
    }
    res.json({ ok: true });
  });

  router.post("/api/auth/email/verify", requireCsrf, async (req, res) => {
    const cfg = getConfig();
    const ipMasked = maskIp(getClientIp(req));
    const parsed = emailVerifySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: "Invalid or expired code." });
      return;
    }
    const email = parsed.data.email.toLowerCase();
    const emailHash = sha256WithSecret(email, cfg.sessionSecret);
    const codeRec = await store.getLatestActiveLoginCode(email);

    if (!codeRec || Date.parse(codeRec.expiresAt) <= Date.now() || codeRec.attempts >= 5) {
      await store.recordLoginEvent({ method: "email", result: "failed", emailHash, ipMasked, reason: "Expired or invalidated code" });
      res.status(400).json({ ok: false, error: "Invalid or expired code." });
      return;
    }

    const expectedHash = sha256WithSecret(`${email}:${parsed.data.code}`, cfg.sessionSecret);
    if (!safeEqualHex(codeRec.codeHash, expectedHash)) {
      const attempts = await store.incrementLoginCodeAttempts(codeRec.id);
      if (attempts >= 5) await store.markLoginCodeUsed(codeRec.id);
      await store.recordLoginEvent({ method: "email", result: "failed", emailHash, ipMasked, reason: "Wrong code" });
      res.status(400).json({ ok: false, error: "Invalid or expired code." });
      return;
    }

    await store.markLoginCodeUsed(codeRec.id);

    let user = await store.getUserByEmail(email);
    if (!user) {
      const baseName = email.split("@")[0]!.replace(/[^a-zA-Z0-9 ]/g, "").slice(0, 14) || "Player";
      user = await store.createUser({ email, displayName: baseName.length >= 2 ? baseName : "Player" });
    }
    if (user.isDisabled) {
      await store.recordLoginEvent({ method: "email", result: "blocked", emailHash, ipMasked, reason: "Account disabled" });
      res.status(403).json({ ok: false, error: "Invalid or expired code." });
      return;
    }

    await createUserSession(res, store, cfg, user.id);
    await store.recordLoginEvent({ method: "email", result: "success", emailHash, ipMasked, reason: "" });
    res.json({ ok: true, user: publicUserDto(user) });
  });

  // B. GOOGLE OAUTH 2.0 (Authorization Code + PKCE + OIDC)
  router.get("/api/auth/google/start", (req, res) => {
    const cfg = getConfig();
    if (!cfg.googleClientId || !cfg.googleClientSecret) {
      res.status(404).json({ ok: false, error: "Not configured" });
      return;
    }
    const state = generateOpaqueToken(24);
    const nonce = generateOpaqueToken(24);
    const verifier = generateOpaqueToken(32);
    const challenge = pkceChallengeFromVerifier(verifier);
    const origin = `${req.protocol}://${req.get("host")}`;
    const redirectUri = `${origin}/api/auth/google/callback`;

    const signedTemp = signPayload({ state, nonce, verifier, redirectUri, exp: Date.now() + 600_000 }, cfg.sessionSecret);
    setCookie(res, OAUTH_TEMP_COOKIE, signedTemp, {
      maxAgeSec: 600,
      httpOnly: true,
      sameSite: "lax",
      secure: cfg.isProd,
    });

    const params = new URLSearchParams({
      client_id: cfg.googleClientId,
      redirect_uri: redirectUri,
      response_type: "code",
      scope: "openid email profile",
      state,
      nonce,
      code_challenge: challenge,
      code_challenge_method: "S256",
    });
    res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
  });

  router.get("/api/auth/google/callback", async (req, res) => {
    const cfg = getConfig();
    const ipMasked = maskIp(getClientIp(req));
    const cookies = parseCookies(req);
    const tempRaw = cookies[OAUTH_TEMP_COOKIE];
    clearCookie(res, OAUTH_TEMP_COOKIE, cfg.isProd, "lax");

    const temp = tempRaw
      ? verifySignedPayload<{ state: string; nonce: string; verifier: string; redirectUri: string; exp: number }>(
          tempRaw,
          cfg.sessionSecret
        )
      : null;

    const code = typeof req.query.code === "string" ? req.query.code : "";
    const state = typeof req.query.state === "string" ? req.query.state : "";

    if (!temp || temp.exp <= Date.now() || !code || !state || !safeEqualHex(temp.state, state)) {
      await store.recordLoginEvent({ method: "google", result: "failed", emailHash: "", ipMasked, reason: "State mismatch" });
      res.redirect("/?auth_error=google");
      return;
    }

    try {
      const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: cfg.googleClientId,
          client_secret: cfg.googleClientSecret,
          code,
          code_verifier: temp.verifier,
          grant_type: "authorization_code",
          redirect_uri: temp.redirectUri,
        }),
      });
      const tokenJson = (await tokenRes.json()) as { id_token?: string };
      if (!tokenRes.ok || !tokenJson.id_token) {
        await store.recordLoginEvent({ method: "google", result: "failed", emailHash: "", ipMasked, reason: "Token exchange failed" });
        res.redirect("/?auth_error=google");
        return;
      }

      const { payload } = await jwtVerify(tokenJson.id_token, GOOGLE_JWKS, {
        issuer: ["https://accounts.google.com", "accounts.google.com"],
        audience: cfg.googleClientId,
      });

      const sub = typeof payload.sub === "string" ? payload.sub : "";
      const email = typeof payload.email === "string" ? payload.email.toLowerCase() : "";
      const emailVerified = payload.email_verified === true;
      const tokenNonce = typeof payload.nonce === "string" ? payload.nonce : "";

      if (!sub || !email || !emailVerified || !safeEqualHex(temp.nonce, tokenNonce)) {
        await store.recordLoginEvent({
          method: "google",
          result: "failed",
          emailHash: email ? sha256WithSecret(email, cfg.sessionSecret) : "",
          ipMasked,
          reason: "Unverified email or nonce mismatch",
        });
        res.redirect("/?auth_error=google");
        return;
      }

      const emailHash = sha256WithSecret(email, cfg.sessionSecret);
      let user = await store.getUserByGoogleSub(sub);
      if (!user) {
        user = await store.getUserByEmail(email);
        if (user) {
          user = await store.updateUser(user.id, { googleSub: sub });
        } else {
          const rawName = typeof payload.name === "string" ? payload.name.replace(/[^a-zA-Z0-9 ]/g, "").trim().slice(0, 16) : "";
          user = await store.createUser({
            email,
            displayName: rawName.length >= 2 ? rawName : "Player",
            googleSub: sub,
          });
        }
      }
      if (!user || user.isDisabled) {
        await store.recordLoginEvent({ method: "google", result: "blocked", emailHash, ipMasked, reason: "Account disabled" });
        res.redirect("/?auth_error=google");
        return;
      }

      await createUserSession(res, store, cfg, user.id);
      await store.recordLoginEvent({ method: "google", result: "success", emailHash, ipMasked, reason: "" });
      res.redirect("/");
    } catch {
      await store.recordLoginEvent({ method: "google", result: "failed", emailHash: "", ipMasked, reason: "OIDC verification failed" });
      res.redirect("/?auth_error=google");
    }
  });

  // C. GITHUB OAUTH 2.0 (optional)
  router.get("/api/auth/github/start", (req, res) => {
    const cfg = getConfig();
    if (!cfg.githubClientId || !cfg.githubClientSecret) {
      res.status(404).json({ ok: false, error: "Not configured" });
      return;
    }
    const state = generateOpaqueToken(24);
    const origin = `${req.protocol}://${req.get("host")}`;
    const redirectUri = `${origin}/api/auth/github/callback`;
    const signedTemp = signPayload({ state, redirectUri, exp: Date.now() + 600_000 }, cfg.sessionSecret);
    setCookie(res, OAUTH_TEMP_COOKIE, signedTemp, {
      maxAgeSec: 600,
      httpOnly: true,
      sameSite: "lax",
      secure: cfg.isProd,
    });
    const params = new URLSearchParams({
      client_id: cfg.githubClientId,
      redirect_uri: redirectUri,
      scope: "user:email",
      state,
    });
    res.redirect(`https://github.com/login/oauth/authorize?${params.toString()}`);
  });

  router.get("/api/auth/github/callback", async (req, res) => {
    const cfg = getConfig();
    const ipMasked = maskIp(getClientIp(req));
    const cookies = parseCookies(req);
    const tempRaw = cookies[OAUTH_TEMP_COOKIE];
    clearCookie(res, OAUTH_TEMP_COOKIE, cfg.isProd, "lax");
    const temp = tempRaw
      ? verifySignedPayload<{ state: string; redirectUri: string; exp: number }>(tempRaw, cfg.sessionSecret)
      : null;

    const code = typeof req.query.code === "string" ? req.query.code : "";
    const state = typeof req.query.state === "string" ? req.query.state : "";

    if (!temp || temp.exp <= Date.now() || !code || !state || !safeEqualHex(temp.state, state)) {
      await store.recordLoginEvent({ method: "github", result: "failed", emailHash: "", ipMasked, reason: "State mismatch" });
      res.redirect("/?auth_error=github");
      return;
    }

    try {
      const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
        method: "POST",
        headers: { Accept: "application/json", "Content-Type": "application/json" },
        body: JSON.stringify({
          client_id: cfg.githubClientId,
          client_secret: cfg.githubClientSecret,
          code,
          redirect_uri: temp.redirectUri,
        }),
      });
      const tokenJson = (await tokenRes.json()) as { access_token?: string };
      if (!tokenJson.access_token) {
        await store.recordLoginEvent({ method: "github", result: "failed", emailHash: "", ipMasked, reason: "Token exchange failed" });
        res.redirect("/?auth_error=github");
        return;
      }

      const [uRes, eRes] = await Promise.all([
        fetch("https://api.github.com/user", { headers: { Authorization: `Bearer ${tokenJson.access_token}` } }),
        fetch("https://api.github.com/user/emails", { headers: { Authorization: `Bearer ${tokenJson.access_token}` } }),
      ]);
      const ghUser = (await uRes.json()) as { id?: number; login?: string };
      const ghEmails = (await eRes.json()) as Array<{ email: string; primary: boolean; verified: boolean }>;
      const primary = Array.isArray(ghEmails) ? ghEmails.find((e) => e.primary && e.verified) : undefined;
      if (!ghUser.id || !primary) {
        await store.recordLoginEvent({ method: "github", result: "failed", emailHash: "", ipMasked, reason: "No verified primary email" });
        res.redirect("/?auth_error=github");
        return;
      }

      const ghId = String(ghUser.id);
      const email = primary.email.toLowerCase();
      const emailHash = sha256WithSecret(email, cfg.sessionSecret);

      let user = await store.getUserByGithubId(ghId);
      if (!user) {
        user = await store.getUserByEmail(email);
        if (user) {
          user = await store.updateUser(user.id, { githubId: ghId });
        } else {
          const clean = (ghUser.login || "Player").replace(/[^a-zA-Z0-9 ]/g, "").slice(0, 16) || "Player";
          user = await store.createUser({ email, displayName: clean.length >= 2 ? clean : "Player", githubId: ghId });
        }
      }
      if (!user || user.isDisabled) {
        await store.recordLoginEvent({ method: "github", result: "blocked", emailHash, ipMasked, reason: "Account disabled" });
        res.redirect("/?auth_error=github");
        return;
      }

      await createUserSession(res, store, cfg, user.id);
      await store.recordLoginEvent({ method: "github", result: "success", emailHash, ipMasked, reason: "" });
      res.redirect("/");
    } catch {
      await store.recordLoginEvent({ method: "github", result: "failed", emailHash: "", ipMasked, reason: "GitHub OAuth error" });
      res.redirect("/?auth_error=github");
    }
  });

  // LOGOUT
  router.post("/api/auth/logout", requireCsrf, async (req, res) => {
    const cfg = getConfig();
    const ipMasked = maskIp(getClientIp(req));
    const cookies = parseCookies(req);
    const raw = cookies[USER_COOKIE_NAME];
    if (raw) {
      await store.deleteSessionByTokenHash(sha256WithSecret(raw, cfg.sessionSecret));
    }
    clearCookie(res, USER_COOKIE_NAME, cfg.isProd, "lax");
    clearCookie(res, ADMIN_COOKIE_NAME, cfg.isProd, "strict");
    await store.recordLoginEvent({ method: "logout", result: "success", emailHash: "", ipMasked, reason: "" });
    res.json({ ok: true });
  });

  router.post("/api/auth/logout-all", requireCsrf, async (req, res) => {
    const cfg = getConfig();
    const user = await resolveUserFromRequest(req, store, cfg);
    if (!user) {
      res.status(401).json({ ok: false, error: "Sign in required." });
      return;
    }
    await store.deleteAllUserSessions(user.id);
    clearCookie(res, USER_COOKIE_NAME, cfg.isProd, "lax");
    res.json({ ok: true });
  });

  // PROFILE
  router.get("/api/profile", async (req, res) => {
    const cfg = getConfig();
    const user = await resolveUserFromRequest(req, store, cfg);
    if (!user) {
      res.status(401).json({ ok: false, error: "Sign in required." });
      return;
    }
    const [records, matches] = await Promise.all([store.listUserRecords(user.id), store.listMatches(user.id)]);
    const progress = LEVEL_RULES.calculateLevel(matches.length);
    res.json({
      ok: true,
      user: publicUserDto(user),
      records,
      matches,
      progress,
      builtinAvatars: BUILTIN_PIXEL_AVATARS,
    });
  });

  router.patch("/api/profile", requireCsrf, async (req, res) => {
    const cfg = getConfig();
    const user = await resolveUserFromRequest(req, store, cfg);
    if (!user) {
      res.status(401).json({ ok: false, error: "Sign in required." });
      return;
    }
    const parsed = profileUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: "Invalid profile data." });
      return;
    }
    const patch: Partial<Pick<UserRecord, "displayName" | "avatarKey">> = {};
    if (parsed.data.displayName) patch.displayName = parsed.data.displayName;
    if (parsed.data.avatarKey) {
      const av = parsed.data.avatarKey;
      const isBuiltin = BUILTIN_PIXEL_AVATARS.includes(av) || AVATAR_CATALOG.some((a) => a.id === av);
      const isValidDataImg = /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(av) && av.length <= 1_400_000;
      if (!isBuiltin && !isValidDataImg) {
        res.status(400).json({ ok: false, error: "Invalid avatar format." });
        return;
      }
      patch.avatarKey = av;
    }
    const updated = await store.updateUser(user.id, patch);
    res.json({ ok: true, user: updated ? publicUserDto(updated) : null });
  });

  router.post("/api/profile/unlink", requireCsrf, async (req, res) => {
    const cfg = getConfig();
    const user = await resolveUserFromRequest(req, store, cfg);
    if (!user) {
      res.status(401).json({ ok: false, error: "Sign in required." });
      return;
    }
    const parsed = unlinkSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: "Invalid method." });
      return;
    }
    const methodsCount = [user.email, user.googleSub, user.githubId].filter(Boolean).length;
    if (methodsCount <= 1) {
      res.status(400).json({ ok: false, error: "Keep at least one sign-in method." });
      return;
    }
    const patch: Partial<Pick<UserRecord, "email" | "googleSub" | "githubId">> = {};
    if (parsed.data.method === "email") patch.email = null;
    if (parsed.data.method === "google") patch.googleSub = null;
    if (parsed.data.method === "github") patch.githubId = null;
    const updated = await store.updateUser(user.id, patch);
    res.json({ ok: true, user: updated ? publicUserDto(updated) : null });
  });

  router.delete("/api/profile/match/:id", requireCsrf, async (req, res) => {
    const cfg = getConfig();
    const user = await resolveUserFromRequest(req, store, cfg);
    if (!user) {
      res.status(401).json({ ok: false, error: "Sign in required." });
      return;
    }
    const ok = await store.deleteUserMatchEntry(user.id, req.params.id);
    res.json({ ok });
  });

  router.delete("/api/profile", requireCsrf, async (req, res) => {
    const cfg = getConfig();
    const user = await resolveUserFromRequest(req, store, cfg);
    if (!user) {
      res.status(401).json({ ok: false, error: "Sign in required." });
      return;
    }
    await store.deleteUserAccount(user.id);
    clearCookie(res, USER_COOKIE_NAME, cfg.isProd, "lax");
    res.json({ ok: true });
  });

  // FEEDBACK (About page)
  router.post("/api/feedback", requireCsrf, async (req, res) => {
    const cfg = getConfig();
    const ip = getClientIp(req);
    const ipMasked = maskIp(ip);
    const parsed = feedbackSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: "Please enter 10 to 1000 characters." });
      return;
    }
    // Honeypot hidden field: silently discard if filled
    if (parsed.data.website && parsed.data.website.trim().length > 0) {
      res.json({ ok: true });
      return;
    }

    const user = await resolveUserFromRequest(req, store, cfg);
    const ipLim = await store.checkAndIncrementRateLimit(`fb:ip:${ip}`, 3, 3600_000);
    if (!ipLim.allowed) {
      res.status(429).json({ ok: false, error: "Too many feedback submissions. Please try again later." });
      return;
    }
    if (user) {
      const uLim = await store.checkAndIncrementRateLimit(`fb:user:${user.id}`, 10, 24 * 3600_000);
      if (!uLim.allowed) {
        res.status(429).json({ ok: false, error: "Daily feedback limit reached." });
        return;
      }
    }

    await store.createFeedback({
      userId: user?.id ?? null,
      displayName: user?.displayName || parsed.data.displayName?.trim() || "Anonymous",
      category: parsed.data.category,
      message: parsed.data.message,
      contactEmail: parsed.data.contactEmail?.trim() || null,
      ipMasked,
    });
    emitAdminUpdate("feedback");
    res.json({ ok: true });
  });

  // APP DOWNLOAD TRACKING (Windows .exe, Android .apk, PWA)
  const appDownloadSchema = z.object({
    platform: z.enum(["windows", "android", "pwa"]),
    actorName: z.string().max(40).optional(),
  });

  function summarizeDevice(uaRaw: string | undefined): string {
    const ua = uaRaw ?? "";
    const os = /Android/i.test(ua)
      ? "Android"
      : /iPhone|iPad|iPod/i.test(ua)
        ? "iOS"
        : /Windows/i.test(ua)
          ? "Windows"
          : /Mac OS X/i.test(ua)
            ? "macOS"
            : /Linux/i.test(ua)
              ? "Linux"
              : "Unknown OS";
    const browser = /Edg\//i.test(ua)
      ? "Edge"
      : /Chrome\//i.test(ua)
        ? "Chrome"
        : /Firefox\//i.test(ua)
          ? "Firefox"
          : /Safari\//i.test(ua)
            ? "Safari"
            : "Browser";
    return `${os} · ${browser}`;
  }

  router.post("/api/app-downloads", requireCsrf, async (req, res) => {
    const cfg = getConfig();
    const ip = getClientIp(req);
    const ipMasked = maskIp(ip);
    const parsed = appDownloadSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false });
      return;
    }
    const lim = await store.checkAndIncrementRateLimit(`dl:ip:${ip}`, 30, 3600_000);
    if (!lim.allowed) {
      res.status(429).json({ ok: false });
      return;
    }
    const user = await resolveUserFromRequest(req, store, cfg);
    const displayName =
      user?.displayName || parsed.data.actorName?.trim().slice(0, 32) || "Guest";
    await store.recordAppDownload({
      userId: user?.id ?? null,
      displayName,
      platform: parsed.data.platform,
      deviceInfo: summarizeDevice(req.headers["user-agent"]),
      ipMasked,
    });
    emitAdminUpdate("all");
    res.json({ ok: true });
  });

  // E. ADMIN LOGIN (password only)
  router.post("/api/admin/login", requireCsrf, async (req, res) => {
    const cfg = getConfig();
    const ip = getClientIp(req);
    const ipMasked = maskIp(ip);

    const parsed = adminLoginSchema.safeParse(req.body);
    const failCounter = await store.checkAndIncrementRateLimit(`admin:fails:${ip}`, 5, 30 * 60_000);
    if (!failCounter.allowed) {
      await store.recordLoginEvent({ method: "admin", result: "blocked", emailHash: "", ipMasked, reason: "Too many failures" });
      await store.recordAdminAudit("failed_admin_login_blocked", "admin_login", ipMasked);
      res.status(429).json({ ok: false, error: "Too many attempts. Try again later." });
      return;
    }

    if (!parsed.success || !cfg.adminPasswordHash) {
      await store.recordLoginEvent({ method: "admin", result: "failed", emailHash: "", ipMasked, reason: "Bad password" });
      await store.recordAdminAudit("failed_admin_login", "admin_login", ipMasked);
      res.status(401).json({ ok: false, error: "Incorrect password." });
      return;
    }

    const match = await bcrypt.compare(parsed.data.password, cfg.adminPasswordHash);
    if (!match) {
      await store.recordLoginEvent({ method: "admin", result: "failed", emailHash: "", ipMasked, reason: "Bad password" });
      await store.recordAdminAudit("failed_admin_login", "admin_login", ipMasked);
      res.status(401).json({ ok: false, error: "Incorrect password." });
      return;
    }

    const payload: AdminCookiePayload = {
      role: "admin",
      exp: Date.now() + 8 * 3600 * 1000,
      sid: generateOpaqueToken(16),
    };
    const signed = signPayload(payload, cfg.sessionSecret);
    setCookie(res, ADMIN_COOKIE_NAME, signed, {
      maxAgeSec: 8 * 3600,
      httpOnly: true,
      sameSite: "strict",
      secure: cfg.isProd,
    });

    await store.recordLoginEvent({ method: "admin", result: "success", emailHash: "", ipMasked, reason: "" });
    await store.recordAdminAudit("admin_login_success", "admin_login", ipMasked);
    res.json({ ok: true, adminPath: `/${cfg.adminPath}` });
  });

  router.post("/api/admin/logout", requireCsrf, (req, res) => {
    const cfg = getConfig();
    clearCookie(res, ADMIN_COOKIE_NAME, cfg.isProd, "strict");
    res.json({ ok: true });
  });

  return router;
}
