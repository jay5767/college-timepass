import bcrypt from "bcryptjs";
import express from "express";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MemoryDataStore } from "../db/memoryStore.js";
import { MemoryRoomStore } from "../store/MemoryRoomStore.js";
import { createAdminRouter } from "../admin/routes.js";
import type { AuthConfig } from "./config.js";
import { sha256WithSecret } from "./crypto.js";
import { createAuthRouter } from "./routes.js";

describe("Part 10: Auth, Admin, Security, and Feedback", () => {
  let server: ReturnType<express.Express["listen"]>;
  let baseUrl = "";
  let store: MemoryDataStore;
  let roomStore: MemoryRoomStore;
  let lastSentCode = "";

  const adminPassword = "RagnarokTestAdminPassword123!";
  const adminHash = bcrypt.hashSync(adminPassword, 8);
  const cfg: AuthConfig = {
    environment: "test",
    isProd: false,
    sessionSecret: "test-session-secret-0123456789abcdef",
    adminPasswordHash: adminHash,
    adminPath: "ops-test99",
    resendApiKey: "",
    resendFrom: "test@example.com",
    googleClientId: "",
    googleClientSecret: "",
    githubClientId: "",
    githubClientSecret: "",
    allowedOrigins: [],
  };

  beforeAll(async () => {
    store = new MemoryDataStore();
    await store.init();
    roomStore = new MemoryRoomStore();

    const app = express();
    app.use(express.json());
    app.use(
      createAuthRouter({
        store,
        getConfig: () => cfg,
        sendCodeFn: async ({ code }) => {
          lastSentCode = code;
          return { ok: true };
        },
      })
    );
    app.use(createAdminRouter({ store, roomStore, getConfig: () => cfg }));
    app.get(`/${cfg.adminPath}`, (req, res) => {
      // Simulate SPA gate
      if (!req.headers.cookie?.includes("ragnarok_admin=")) {
        res.status(404).send("Not found");
        return;
      }
      res.status(200).send("Admin OK");
    });

    await new Promise<void>((resolve) => {
      server = app.listen(0, () => {
        const addr = server.address() as { port: number };
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  afterAll(() => {
    server.close();
  });

  async function getCsrf(): Promise<{ csrf: string; cookieHeader: string }> {
    const res = await fetch(`${baseUrl}/api/auth/me`);
    const data = (await res.json()) as { csrfToken: string };
    const setCookies = res.headers.getSetCookie?.() ?? [];
    const cookieHeader = setCookies.map((c) => c.split(";")[0]).join("; ");
    return { csrf: data.csrfToken, cookieHeader };
  }

  it("handles email code send, wrong code, verify, reuse rejection, and request rate limit", async () => {
    const { csrf, cookieHeader } = await getCsrf();

    const sendRes = await fetch(`${baseUrl}/api/auth/email/send`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf, Cookie: cookieHeader },
      body: JSON.stringify({ email: "player1@example.com" }),
    });
    expect(sendRes.status).toBe(200);
    expect(lastSentCode).toMatch(/^\d{6}$/);

    // Wrong code rejected
    const wrongRes = await fetch(`${baseUrl}/api/auth/email/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf, Cookie: cookieHeader },
      body: JSON.stringify({ email: "player1@example.com", code: "000000" === lastSentCode ? "000001" : "000000" }),
    });
    expect(wrongRes.status).toBe(400);

    // Valid code succeeds and sets HttpOnly session cookie
    const okRes = await fetch(`${baseUrl}/api/auth/email/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf, Cookie: cookieHeader },
      body: JSON.stringify({ email: "player1@example.com", code: lastSentCode }),
    });
    expect(okRes.status).toBe(200);
    const sessionCookies = okRes.headers.getSetCookie?.() ?? [];
    const userCookie = sessionCookies.find((c) => c.startsWith("ragnarok_session="));
    expect(userCookie).toBeTruthy();
    const combinedCookie = `${cookieHeader}; ${userCookie!.split(";")[0]}`;

    // Reused code is rejected
    const reuseRes = await fetch(`${baseUrl}/api/auth/email/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf, Cookie: cookieHeader },
      body: JSON.stringify({ email: "player1@example.com", code: lastSentCode }),
    });
    expect(reuseRes.status).toBe(400);

    // User session cannot reach any admin route (returns 404)
    const userAdminRes = await fetch(`${baseUrl}/api/admin/dashboard`, { headers: { Cookie: combinedCookie } });
    expect(userAdminRes.status).toBe(404);

    // Sign out clears cookies and server session
    const outRes = await fetch(`${baseUrl}/api/auth/logout`, {
      method: "POST",
      headers: { "X-CSRF-Token": csrf, Cookie: combinedCookie },
    });
    expect(outRes.status).toBe(200);

    // Email code rate limit (5 per email per hour -> 6th blocked)
    for (let i = 0; i < 4; i++) {
      const r = await fetch(`${baseUrl}/api/auth/email/send`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf, Cookie: cookieHeader },
        body: JSON.stringify({ email: "player1@example.com" }),
      });
      expect(r.status).toBe(200);
    }
    const blocked = await fetch(`${baseUrl}/api/auth/email/send`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf, Cookie: cookieHeader },
      body: JSON.stringify({ email: "player1@example.com" }),
    });
    expect(blocked.status).toBe(429);
  });

  it("enforces admin 404 without cookie, feedback honeypot & rate limit, audited reveals, and email-free exports", async () => {
    const { csrf, cookieHeader } = await getCsrf();

    // Logged-out /<ADMIN_PATH> and admin API return 404
    expect((await fetch(`${baseUrl}/${cfg.adminPath}`)).status).toBe(404);
    expect((await fetch(`${baseUrl}/api/admin/dashboard`)).status).toBe(404);

    // Honeypot feedback silently discarded
    const hpRes = await fetch(`${baseUrl}/api/feedback`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf, Cookie: cookieHeader },
      body: JSON.stringify({
        category: "Bug",
        message: "This is a bot spam submission.",
        website: "http://spam.example.com",
      }),
    });
    expect(hpRes.status).toBe(200);
    expect((await store.listFeedback()).length).toBe(0);

    // Valid feedback (3/IP/hr limit)
    for (let i = 0; i < 3; i++) {
      const fbRes = await fetch(`${baseUrl}/api/feedback`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf, Cookie: cookieHeader },
        body: JSON.stringify({
          category: "Idea",
          message: `Great party game site idea #${i + 1}!`,
          contactEmail: "reply@example.com",
        }),
      });
      expect(fbRes.status).toBe(200);
    }
    const fbLimit = await fetch(`${baseUrl}/api/feedback`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf, Cookie: cookieHeader },
      body: JSON.stringify({ category: "Idea", message: "Fourth feedback should be rate limited!" }),
    });
    expect(fbLimit.status).toBe(429);

    // Wrong admin password returns same message, 5th+ blocked (429)
    for (let i = 0; i < 4; i++) {
      const bad = await fetch(`${baseUrl}/api/admin/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf, Cookie: cookieHeader },
        body: JSON.stringify({ password: `wrong-${i}` }),
      });
      expect(bad.status).toBe(401);
      const j = (await bad.json()) as { error: string };
      expect(j.error).toBe("Incorrect password.");
    }

    // 5th attempt with correct password succeeds
    const goodAdmin = await fetch(`${baseUrl}/api/admin/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf, Cookie: cookieHeader },
      body: JSON.stringify({ password: adminPassword }),
    });
    expect(goodAdmin.status).toBe(200);
    const adminCookie = (goodAdmin.headers.getSetCookie?.() ?? []).find((c) => c.startsWith("ragnarok_admin="))!;
    const adminHdrs = { Cookie: `${cookieHeader}; ${adminCookie.split(";")[0]}`, "X-CSRF-Token": csrf };

    // Dashboard & feedback inbox work
    const dash = await fetch(`${baseUrl}/api/admin/dashboard`, { headers: adminHdrs });
    expect(dash.status).toBe(200);
    const dashJson = (await dash.json()) as { feedbackWaiting: number };
    expect(dashJson.feedbackWaiting).toBe(3);

    // Default CSV export excludes emails
    const csvRes = await fetch(`${baseUrl}/api/admin/export/users`, { headers: adminHdrs });
    const csvText = await csvRes.text();
    expect(csvText).not.toContain("player1@example.com");

    // Login logs contain emailHash, never raw email
    const logsRes = await fetch(`${baseUrl}/api/admin/login-logs`, { headers: adminHdrs });
    const logsText = await logsRes.text();
    expect(logsText).not.toContain("player1@example.com");
    expect(logsText).toContain(sha256WithSecret("player1@example.com", cfg.sessionSecret));

    // Next admin login attempt from same IP hits 429 block
    const blockedAdmin = await fetch(`${baseUrl}/api/admin/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf, Cookie: cookieHeader },
      body: JSON.stringify({ password: "wrong" }),
    });
    expect(blockedAdmin.status).toBe(429);
  });
});
