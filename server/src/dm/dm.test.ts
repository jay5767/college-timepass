import express from "express";
import type { Server } from "node:http";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AuthConfig } from "../auth/config.js";
import { CSRF_COOKIE_NAME, USER_COOKIE_NAME, sha256WithSecret } from "../auth/crypto.js";
import { MemoryDataStore } from "../db/memoryStore.js";
import { createDmRouter } from "./routes.js";

function makeTestConfig(): AuthConfig {
  return {
    environment: "test",
    isProd: false,
    sessionSecret: "test-secret-key-for-dm-vitest-123456",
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

describe("Direct Messages API, Permissions, Read Receipts & Blocking", () => {
  const store = new MemoryDataStore();
  const cfg = makeTestConfig();
  let server: Server;
  let baseUrl = "";
  const csrfToken = "test-csrf-dm-123";

  let aliceId = "";
  let bobId = "";
  let eveId = "";
  let aliceCookie = "";
  let bobCookie = "";
  let eveCookie = "";

  async function makeCookie(userId: string): Promise<string> {
    const rawToken = `tok-${userId}`;
    const tokenHash = sha256WithSecret(rawToken, cfg.sessionSecret);
    await store.createSession(userId, tokenHash, new Date(Date.now() + 3600_000).toISOString());
    return `${USER_COOKIE_NAME}=${encodeURIComponent(rawToken)}; ${CSRF_COOKIE_NAME}=${csrfToken}`;
  }

  beforeAll(async () => {
    const alice = await store.createUser({ email: "alice@ragnarok.gg", displayName: "Alice" });
    const bob = await store.createUser({ email: "bob@ragnarok.gg", displayName: "Bob" });
    const eve = await store.createUser({ email: "eve@ragnarok.gg", displayName: "Eve" });
    aliceId = alice.id;
    bobId = bob.id;
    eveId = eve.id;
    aliceCookie = await makeCookie(aliceId);
    bobCookie = await makeCookie(bobId);
    eveCookie = await makeCookie(eveId);

    // Make Alice and Bob friends (via friend request accept)
    const req = await store.createFriendRequest(aliceId, bobId);
    await store.acceptFriendRequest(req.id, bobId);

    const app = express();
    app.use(express.json({ limit: "2mb" }));
    app.use(createDmRouter({ store, getConfig: () => cfg }));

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

  it("enforces authentication and friendship rules before starting a DM", async () => {
    const unauth = await fetch(`${baseUrl}/api/dm/conversations`);
    expect(unauth.status).toBe(401);

    // Alice cannot DM Eve because they are not friends
    const nonFriend = await fetch(`${baseUrl}/api/dm/conversations`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: aliceCookie,
        "x-csrf-token": csrfToken,
      },
      body: JSON.stringify({ targetUserId: eveId }),
    });
    expect(nonFriend.status).toBe(403);
  });

  it("delivers messages, tracks unread & read receipts, isolates conversations, and validates images", async () => {
    // Alice starts DM with friend Bob
    const startRes = await fetch(`${baseUrl}/api/dm/conversations`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: aliceCookie,
        "x-csrf-token": csrfToken,
      },
      body: JSON.stringify({ targetUserId: bobId }),
    });
    expect(startRes.status).toBe(200);
    const { conversation } = (await startRes.json()) as { conversation: { id: string } };

    // Reject unsafe SVG image attachment
    const badImg = await fetch(`${baseUrl}/api/dm/conversations/${conversation.id}/messages`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: aliceCookie,
        "x-csrf-token": csrfToken,
      },
      body: JSON.stringify({
        content: "",
        imageData: "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=",
      }),
    });
    expect(badImg.status).toBe(400);

    // Alice sends text + valid PNG image
    const sendRes = await fetch(`${baseUrl}/api/dm/conversations/${conversation.id}/messages`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: aliceCookie,
        "x-csrf-token": csrfToken,
      },
      body: JSON.stringify({
        content: "Hey Bob, ready for Carrom?",
        imageData: "data:image/png;base64,iVBORw0KGgo=",
      }),
    });
    expect(sendRes.status).toBe(201);
    const { message } = (await sendRes.json()) as { message: { id: string } };

    // Eve cannot read Alice & Bob's conversation
    const eveRead = await fetch(`${baseUrl}/api/dm/conversations/${conversation.id}/messages`, {
      headers: { Cookie: eveCookie },
    });
    expect(eveRead.status).toBe(403);

    // Bob sees 1 unread message
    const bobUnread = await fetch(`${baseUrl}/api/dm/unread-count`, {
      headers: { Cookie: bobCookie },
    });
    const bobUnreadJson = (await bobUnread.json()) as { unreadCount: number };
    expect(bobUnreadJson.unreadCount).toBe(1);

    // Bob replies, reacts, and marks read
    const replyRes = await fetch(`${baseUrl}/api/dm/conversations/${conversation.id}/messages`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: bobCookie,
        "x-csrf-token": csrfToken,
      },
      body: JSON.stringify({ content: "Yes! Joining now", replyToId: message.id }),
    });
    expect(replyRes.status).toBe(201);

    const reactRes = await fetch(`${baseUrl}/api/dm/messages/${message.id}/reactions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: bobCookie,
        "x-csrf-token": csrfToken,
      },
      body: JSON.stringify({ emoji: "🔥" }),
    });
    expect(reactRes.status).toBe(200);

    const readRes = await fetch(`${baseUrl}/api/dm/conversations/${conversation.id}/read`, {
      method: "POST",
      headers: { Cookie: bobCookie, "x-csrf-token": csrfToken },
    });
    expect(readRes.status).toBe(200);
    const readJson = (await readRes.json()) as { unreadCount: number };
    expect(readJson.unreadCount).toBe(0);

    // Alice edits & deletes her message
    const editRes = await fetch(`${baseUrl}/api/dm/messages/${message.id}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Cookie: aliceCookie,
        "x-csrf-token": csrfToken,
      },
      body: JSON.stringify({ content: "Edited invite!" }),
    });
    expect(editRes.status).toBe(200);

    const delRes = await fetch(`${baseUrl}/api/dm/messages/${message.id}`, {
      method: "DELETE",
      headers: { Cookie: aliceCookie, "x-csrf-token": csrfToken },
    });
    expect(delRes.status).toBe(200);
  });

  it("supports blocking, unblocking, and reporting inappropriate content", async () => {
    const conv = await store.getOrCreateDmConversation(aliceId, bobId);

    // Bob blocks Alice
    const blockRes = await fetch(`${baseUrl}/api/dm/block/${aliceId}`, {
      method: "POST",
      headers: { Cookie: bobCookie, "x-csrf-token": csrfToken },
    });
    expect(blockRes.status).toBe(200);

    // Alice cannot send messages while blocked
    const blockedSend = await fetch(`${baseUrl}/api/dm/conversations/${conv.id}/messages`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: aliceCookie,
        "x-csrf-token": csrfToken,
      },
      body: JSON.stringify({ content: "Hello?" }),
    });
    expect(blockedSend.status).toBe(403);

    // Bob submits a report
    const reportRes = await fetch(`${baseUrl}/api/dm/report`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: bobCookie,
        "x-csrf-token": csrfToken,
      },
      body: JSON.stringify({
        reportedUserId: aliceId,
        conversationId: conv.id,
        reason: "Spamming messages",
      }),
    });
    expect(reportRes.status).toBe(201);

    // Bob unblocks Alice -> messaging works again
    const unblockRes = await fetch(`${baseUrl}/api/dm/block/${aliceId}`, {
      method: "DELETE",
      headers: { Cookie: bobCookie, "x-csrf-token": csrfToken },
    });
    expect(unblockRes.status).toBe(200);

    const okSend = await fetch(`${baseUrl}/api/dm/conversations/${conv.id}/messages`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: aliceCookie,
        "x-csrf-token": csrfToken,
      },
      body: JSON.stringify({ content: "Back!" }),
    });
    expect(okSend.status).toBe(201);
  });
});
