import express from "express";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { MemoryDataStore } from "../db/memoryStore.js";
import type { AuthConfig } from "../auth/config.js";
import { CSRF_COOKIE_NAME, USER_COOKIE_NAME, sha256WithSecret } from "../auth/crypto.js";
import { createFriendsRouter } from "./routes.js";

function makeTestConfig(): AuthConfig {
  return {
    environment: "test",
    isProd: false,
    sessionSecret: "test-secret-key-for-friends-vitest",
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

describe("Friends API", () => {
  const store = new MemoryDataStore();
  const cfg = makeTestConfig();
  const onlineIds = new Set<string>();
  let server: Server;
  let baseUrl = "";

  let aliceId = "";
  let bobId = "";
  let charlieId = "";
  let aliceCookie = "";
  let bobCookie = "";
  let charlieCookie = "";
  const csrfToken = "aabbccddeeff00112233445566778899";

  async function makeSessionCookie(userId: string) {
    const rawToken = `tok-${userId}`;
    const tokenHash = sha256WithSecret(rawToken, cfg.sessionSecret);
    await store.createSession(userId, tokenHash, new Date(Date.now() + 3600_000).toISOString());
    return `${USER_COOKIE_NAME}=${encodeURIComponent(rawToken)}; ${CSRF_COOKIE_NAME}=${csrfToken}`;
  }

  beforeAll(async () => {
    const alice = await store.createUser({ email: "alice@example.com", displayName: "AlicePlayer" });
    const bob = await store.createUser({ email: "bob@example.com", displayName: "BobBuilder" });
    const charlie = await store.createUser({ email: "charlie@example.com", displayName: "CharliePro" });
    aliceId = alice.id;
    bobId = bob.id;
    charlieId = charlie.id;
    onlineIds.add(bobId);

    aliceCookie = await makeSessionCookie(aliceId);
    bobCookie = await makeSessionCookie(bobId);
    charlieCookie = await makeSessionCookie(charlieId);

    const app = express();
    app.use(express.json());
    app.use(
      createFriendsRouter({
        store,
        getConfig: () => cfg,
        isUserOnline: (uid) => onlineIds.has(uid),
      })
    );
    await new Promise<void>((resolve) => {
      server = app.listen(0, "127.0.0.1", () => {
        const addr = server.address() as { port: number };
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  const api = (path: string, cookie: string, init: RequestInit = {}) =>
    fetch(`${baseUrl}${path}`, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        Cookie: cookie,
        "x-csrf-token": csrfToken,
        ...(init.headers ?? {}),
      },
    });

  it("rejects unauthenticated access", async () => {
    const res = await fetch(`${baseUrl}/api/friends`);
    expect(res.status).toBe(401);
  });

  it("searches by exact username without leaking private fields and handles self-match", async () => {
    const res = await api("/api/friends/search?username=bobbuilder", aliceCookie);
    expect(res.status).toBe(200);
    const data = (await res.json()) as { results: Array<Record<string, unknown>> };
    expect(data.results).toHaveLength(1);
    expect(data.results[0]!.displayName).toBe("BobBuilder");
    expect(data.results[0]!.online).toBe(true);
    expect(data.results[0]!.email).toBeUndefined();

    const selfRes = await api("/api/friends/search?username=AlicePlayer", aliceCookie);
    const selfData = (await selfRes.json()) as { results: unknown[]; selfMatch?: boolean };
    expect(selfData.results).toHaveLength(0);
    expect(selfData.selfMatch).toBe(true);
  });

  it("prevents self-requests, duplicate pending requests, and enforces accept permissions", async () => {
    const selfReq = await api("/api/friends/request", aliceCookie, {
      method: "POST",
      body: JSON.stringify({ targetUserId: aliceId }),
    });
    expect(selfReq.status).toBe(400);

    const sendRes = await api("/api/friends/request", aliceCookie, {
      method: "POST",
      body: JSON.stringify({ username: "BobBuilder" }),
    });
    expect(sendRes.status).toBe(201);
    const sendData = (await sendRes.json()) as { request: { id: string } };
    const reqId = sendData.request.id;

    // Duplicate outgoing request blocked
    const dupRes = await api("/api/friends/request", aliceCookie, {
      method: "POST",
      body: JSON.stringify({ targetUserId: bobId }),
    });
    expect(dupRes.status).toBe(409);

    // Reverse pending request blocked
    const revRes = await api("/api/friends/request", bobCookie, {
      method: "POST",
      body: JSON.stringify({ targetUserId: aliceId }),
    });
    expect(revRes.status).toBe(409);

    // Third user cannot accept Bob's incoming request
    const forbidden = await api(`/api/friends/requests/${reqId}/accept`, charlieCookie, {
      method: "POST",
    });
    expect(forbidden.status).toBe(403);

    // Bob accepts
    const acceptRes = await api(`/api/friends/requests/${reqId}/accept`, bobCookie, {
      method: "POST",
    });
    expect(acceptRes.status).toBe(200);

    // Both see each other in All Friends
    const aliceList = (await (await api("/api/friends", aliceCookie)).json()) as {
      friends: Array<{ userId: string; displayName: string; online: boolean }>;
    };
    expect(aliceList.friends.some((f) => f.userId === bobId && f.online === true)).toBe(true);

    // Duplicate request when already friends blocked
    const alreadyRes = await api("/api/friends/request", aliceCookie, {
      method: "POST",
      body: JSON.stringify({ targetUserId: bobId }),
    });
    expect(alreadyRes.status).toBe(409);
  });

  it("supports cancelling outgoing requests, declining incoming requests, and removing friends", async () => {
    // Alice sends to Charlie, then cancels
    const s1 = (await (
      await api("/api/friends/request", aliceCookie, {
        method: "POST",
        body: JSON.stringify({ targetUserId: charlieId }),
      })
    ).json()) as { request: { id: string } };
    const cancelRes = await api(`/api/friends/requests/${s1.request.id}/cancel`, aliceCookie, {
      method: "POST",
    });
    expect(cancelRes.status).toBe(200);

    // Charlie sends to Alice, Alice declines
    const s2 = (await (
      await api("/api/friends/request", charlieCookie, {
        method: "POST",
        body: JSON.stringify({ targetUserId: aliceId }),
      })
    ).json()) as { request: { id: string } };
    const declineRes = await api(`/api/friends/requests/${s2.request.id}/decline`, aliceCookie, {
      method: "POST",
    });
    expect(declineRes.status).toBe(200);

    // Alice removes Bob
    const delRes = await api(`/api/friends/${bobId}`, aliceCookie, { method: "DELETE" });
    expect(delRes.status).toBe(200);
    const bobList = (await (await api("/api/friends", bobCookie)).json()) as { friends: unknown[] };
    expect(bobList.friends).toHaveLength(0);
  });

  it("assigns unique 8-digit playerIds and finds users by playerId even when usernames match", async () => {
    const dupA = await store.createUser({ email: "jay1@example.com", displayName: "SameName" });
    const dupB = await store.createUser({ email: "jay2@example.com", displayName: "SameName" });
    expect(dupA.playerId).toMatch(/^\d{8}$/);
    expect(dupB.playerId).toMatch(/^\d{8}$/);
    expect(dupA.playerId).not.toBe(dupB.playerId);

    const byName = await api("/api/friends/search?q=SameName", aliceCookie);
    expect(byName.status).toBe(200);
    const byNameData = (await byName.json()) as { results: Array<{ userId: string; playerId: string }> };
    expect(byNameData.results).toHaveLength(2);

    const byId = await api(`/api/friends/search?q=${encodeURIComponent(`#${dupB.playerId}`)}`, aliceCookie);
    expect(byId.status).toBe(200);
    const byIdData = (await byId.json()) as { results: Array<{ userId: string; playerId: string }> };
    expect(byIdData.results).toHaveLength(1);
    expect(byIdData.results[0]!.userId).toBe(dupB.id);
    expect(byIdData.results[0]!.playerId).toBe(dupB.playerId);
  });
});
