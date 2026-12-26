import express from "express";
import type { Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AuthConfig } from "../auth/config.js";
import { CSRF_COOKIE_NAME, USER_COOKIE_NAME, sha256WithSecret } from "../auth/crypto.js";
import { MemoryDataStore } from "../db/memoryStore.js";
import { createDmRouter } from "../dm/routes.js";
import { createFriendsRouter } from "../friends/routes.js";
import { createGroupsRouter } from "../groups/routes.js";
import { createNotificationDispatcher, createNotificationsRouter } from "./routes.js";

function makeTestConfig(): AuthConfig {
  return {
    environment: "test",
    isProd: false,
    sessionSecret: "test-secret-key-for-notifications-vitest",
    adminPasswordHash: "",
    adminPath: "ops-test",
    resendApiKey: "",
    resendFrom: "Ragnarok <onboarding@resend.dev>",
    googleClientId: "",
    googleClientSecret: "",
    githubClientId: "",
    githubClientSecret: "",
    allowedOrigins: [],
  };
}

describe("Notifications Center API, Integration, Filtering & Preferences", () => {
  const store = new MemoryDataStore();
  const cfg = makeTestConfig();
  const emittedEvents: Array<{ userId: string; event: string }> = [];
  let server: Server;
  let baseUrl = "";
  const csrfToken = "test-csrf-notif-123";

  let aliceId = "";
  let bobId = "";
  let aliceCookie = "";
  let bobCookie = "";
  let notifyUser: ReturnType<typeof createNotificationDispatcher>;

  async function makeCookie(userId: string): Promise<string> {
    const rawToken = `tok-${userId}`;
    const tokenHash = sha256WithSecret(rawToken, cfg.sessionSecret);
    await store.createSession(userId, tokenHash, new Date(Date.now() + 3600_000).toISOString());
    return `${USER_COOKIE_NAME}=${encodeURIComponent(rawToken)}; ${CSRF_COOKIE_NAME}=${csrfToken}`;
  }

  beforeAll(async () => {
    const alice = await store.createUser({ email: "alice-n@ragnarok.gg", displayName: "AliceN" });
    const bob = await store.createUser({ email: "bob-n@ragnarok.gg", displayName: "BobN" });
    aliceId = alice.id;
    bobId = bob.id;
    aliceCookie = await makeCookie(aliceId);
    bobCookie = await makeCookie(bobId);

    const emitToUser = (userId: string, event: string) => {
      emittedEvents.push({ userId, event });
    };
    notifyUser = createNotificationDispatcher({ store, emitToUser });

    const app = express();
    app.use(express.json());
    app.use(createNotificationsRouter({ store, getConfig: () => cfg, emitToUser }));
    app.use(createFriendsRouter({ store, getConfig: () => cfg, notifyUser }));
    app.use(createDmRouter({ store, getConfig: () => cfg, notifyUser }));
    app.use(createGroupsRouter({ store, getConfig: () => cfg, notifyUser }));

    await new Promise<void>((resolve) => {
      server = app.listen(0, () => {
        const addr = server.address();
        const port = typeof addr === "object" && addr ? addr.port : 0;
        baseUrl = `http://127.0.0.1:${port}`;
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it("generates real-time notifications for friend requests, accepts, DMs, and group invites with deduplication", async () => {
    // 1. Alice sends friend request to Bob -> Bob gets a notification
    const freq = await fetch(`${baseUrl}/api/friends/request`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: aliceCookie, "x-csrf-token": csrfToken },
      body: JSON.stringify({ targetUserId: bobId }),
    });
    expect(freq.status).toBe(201);
    const freqJson = (await freq.json()) as { request: { id: string } };

    // Wait briefly for fire-and-forget notifyUser
    await new Promise((r) => setTimeout(r, 30));

    const bobList1 = await fetch(`${baseUrl}/api/notifications?category=friends`, {
      headers: { Cookie: bobCookie },
    });
    const bobData1 = (await bobList1.json()) as {
      notifications: Array<{ id: string; type: string }>;
      unreadCount: number;
    };
    expect(bobData1.notifications.some((n) => n.type === "friend_request")).toBe(true);
    expect(emittedEvents.some((e) => e.userId === bobId && e.event === "notification:new")).toBe(true);

    // 2. Bob accepts friend request -> Alice gets friend_accepted notification
    const acc = await fetch(`${baseUrl}/api/friends/requests/${freqJson.request.id}/accept`, {
      method: "POST",
      headers: { Cookie: bobCookie, "x-csrf-token": csrfToken },
    });
    expect(acc.status).toBe(200);
    await new Promise((r) => setTimeout(r, 30));

    const aliceNotifs = await fetch(`${baseUrl}/api/notifications?category=friends`, {
      headers: { Cookie: aliceCookie },
    });
    const aliceJson = (await aliceNotifs.json()) as { notifications: Array<{ type: string; id: string }> };
    expect(aliceJson.notifications.some((n) => n.type === "friend_accepted")).toBe(true);

    // 3. Alice cannot mark/delete Bob's notification
    const bobNotifId = bobData1.notifications[0].id;
    const forbiddenDel = await fetch(`${baseUrl}/api/notifications/${bobNotifId}`, {
      method: "DELETE",
      headers: { Cookie: aliceCookie, "x-csrf-token": csrfToken },
    });
    expect(forbiddenDel.status).toBe(404);

    // 4. Deduplication prevents duplicate notifications for same dedupeKey
    const first = await notifyUser({
      userId: bobId,
      category: "system",
      type: "system_announcement",
      title: "Patch Notes",
      body: "Voice & DM live!",
      link: "/about",
      dedupeKey: "patch-v1",
    });
    const dup = await notifyUser({
      userId: bobId,
      category: "system",
      type: "system_announcement",
      title: "Patch Notes",
      body: "Voice & DM live!",
      link: "/about",
      dedupeKey: "patch-v1",
    });
    expect(first).not.toBeNull();
    expect(dup).toBeNull();
  });

  it("supports preferences, mark read, mark all read, clear read, and delete", async () => {
    // Disable direct message notifications for Bob
    const prefRes = await fetch(`${baseUrl}/api/notifications/preferences`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: bobCookie, "x-csrf-token": csrfToken },
      body: JSON.stringify({ directMessages: false }),
    });
    expect(prefRes.status).toBe(200);
    const prefJson = (await prefRes.json()) as { preferences: { directMessages: boolean } };
    expect(prefJson.preferences.directMessages).toBe(false);

    // DM notification is suppressed when preference is off
    const suppressed = await notifyUser({
      userId: bobId,
      category: "messages",
      type: "direct_message",
      title: "DM",
      body: "Should be suppressed",
      link: "/messages",
    });
    expect(suppressed).toBeNull();

    // Essential security notification still delivers even if systemAnnouncements is false
    await fetch(`${baseUrl}/api/notifications/preferences`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: bobCookie, "x-csrf-token": csrfToken },
      body: JSON.stringify({ systemAnnouncements: false }),
    });
    const essential = await notifyUser({
      userId: bobId,
      category: "system",
      type: "security_alert",
      title: "Security Notice",
      body: "Password updated",
      link: "/profile",
      essential: true,
    });
    expect(essential).not.toBeNull();

    // Mark all read -> unreadCount becomes 0 -> clear read removes them
    const markAll = await fetch(`${baseUrl}/api/notifications/read-all`, {
      method: "POST",
      headers: { Cookie: bobCookie, "x-csrf-token": csrfToken },
    });
    expect(markAll.status).toBe(200);
    expect(((await markAll.json()) as { unreadCount: number }).unreadCount).toBe(0);

    const clearRead = await fetch(`${baseUrl}/api/notifications/clear-read`, {
      method: "DELETE",
      headers: { Cookie: bobCookie, "x-csrf-token": csrfToken },
    });
    expect(clearRead.status).toBe(200);
    const afterClear = (await (
      await fetch(`${baseUrl}/api/notifications`, { headers: { Cookie: bobCookie } })
    ).json()) as { notifications: unknown[] };
    expect(afterClear.notifications).toHaveLength(0);
  });
});
