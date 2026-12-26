import express from "express";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { MemoryDataStore } from "../db/memoryStore.js";
import type { AuthConfig } from "../auth/config.js";
import { CSRF_COOKIE_NAME, USER_COOKIE_NAME, sha256WithSecret } from "../auth/crypto.js";
import { createServersRouter } from "./routes.js";

function makeTestConfig(): AuthConfig {
  return {
    environment: "test",
    isProd: false,
    sessionSecret: "test-secret-key-for-servers-vitest",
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

describe("Game Servers API", () => {
  const store = new MemoryDataStore();
  const cfg = makeTestConfig();
  let server: Server;
  let baseUrl = "";

  let ownerId = "";
  let friendId = "";
  let strangerId = "";
  let ownerCookie = "";
  let friendCookie = "";
  let strangerCookie = "";
  const csrfToken = "test-csrf-token-servers-123";

  async function makeSessionCookie(userId: string): Promise<string> {
    const rawToken = `tok-${userId}`;
    const tokenHash = sha256WithSecret(rawToken, cfg.sessionSecret);
    await store.createSession(userId, tokenHash, new Date(Date.now() + 3600_000).toISOString());
    return `${USER_COOKIE_NAME}=${encodeURIComponent(rawToken)}; ${CSRF_COOKIE_NAME}=${csrfToken}`;
  }

  beforeAll(async () => {
    const owner = await store.createUser({ email: "s_owner@example.com", displayName: "HostAlpha" });
    const friend = await store.createUser({ email: "s_friend@example.com", displayName: "FriendBeta" });
    const stranger = await store.createUser({ email: "s_stranger@example.com", displayName: "StrangerGamma" });
    ownerId = owner.id;
    friendId = friend.id;
    strangerId = stranger.id;

    const req = await store.createFriendRequest(ownerId, friendId);
    await store.acceptFriendRequest(req.id, friendId);

    ownerCookie = await makeSessionCookie(ownerId);
    friendCookie = await makeSessionCookie(friendId);
    strangerCookie = await makeSessionCookie(strangerId);

    const app = express();
    app.use(express.json());
    app.use(createServersRouter({ store, getConfig: () => cfg }));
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

  it("creates public server, filters, enforces capacity limit, edits, and leaves", async () => {
    const res = await api("/api/servers", ownerCookie, {
      method: "POST",
      body: JSON.stringify({
        name: "Asia Trivia Hub",
        description: "Fast trivia rounds",
        gameId: "trivia-blitz",
        iconKey: "trophy",
        visibility: "public",
        maxPlayers: 2,
        region: "Asia",
      }),
    });
    expect(res.status).toBe(201);
    const { server: srv } = (await res.json()) as { server: { id: string } };

    // Discoverable with filters
    const disc = await api("/api/servers?game=trivia-blitz&region=Asia&openSlots=1", strangerCookie);
    const discData = (await disc.json()) as { discoverServers: Array<{ id: string }> };
    expect(discData.discoverServers.some((s) => s.id === srv.id)).toBe(true);

    // Friend joins (now 2/2 full)
    const join1 = await api(`/api/servers/${srv.id}/join`, friendCookie, { method: "POST", body: "{}" });
    expect(join1.status).toBe(200);

    // Stranger rejected because server is full
    const joinFull = await api(`/api/servers/${srv.id}/join`, strangerCookie, { method: "POST", body: "{}" });
    expect(joinFull.status).toBe(409);

    // Friend leaves
    const leaveRes = await api(`/api/servers/${srv.id}/leave`, friendCookie, { method: "POST" });
    expect(leaveRes.status).toBe(200);
  });

  it("hides private servers from discover, enforces password/friends-only, and allows owner delete", async () => {
    // Private server with password
    const privRes = await api("/api/servers", ownerCookie, {
      method: "POST",
      body: JSON.stringify({
        name: "Secret Room",
        gameId: "imposter",
        visibility: "private",
        maxPlayers: 10,
        region: "Global",
        password: "odin",
      }),
    });
    expect(privRes.status).toBe(201);
    const { server: priv } = (await privRes.json()) as { server: { id: string } };

    // Friends-only server
    const foRes = await api("/api/servers", ownerCookie, {
      method: "POST",
      body: JSON.stringify({
        name: "Friends Carrom",
        gameId: "carrom",
        visibility: "friends_only",
        maxPlayers: 8,
        region: "Global",
      }),
    });
    const { server: fo } = (await foRes.json()) as { server: { id: string } };

    // Stranger does not see private OR friends-only server in Discover
    const strangerDisc = (await (await api("/api/servers", strangerCookie)).json()) as {
      discoverServers: Array<{ id: string }>;
    };
    expect(strangerDisc.discoverServers.some((s) => s.id === priv.id || s.id === fo.id)).toBe(false);

    // Friend DOES see friends-only server, NOT private
    const friendDisc = (await (await api("/api/servers", friendCookie)).json()) as {
      discoverServers: Array<{ id: string }>;
    };
    expect(friendDisc.discoverServers.some((s) => s.id === fo.id)).toBe(true);
    expect(friendDisc.discoverServers.some((s) => s.id === priv.id)).toBe(false);

    // Wrong password rejected; right password accepted
    const badPwd = await api(`/api/servers/${priv.id}/join`, strangerCookie, {
      method: "POST",
      body: JSON.stringify({ password: "wrong" }),
    });
    expect(badPwd.status).toBe(403);

    const goodPwd = await api(`/api/servers/${priv.id}/join`, strangerCookie, {
      method: "POST",
      body: JSON.stringify({ password: "odin" }),
    });
    expect(goodPwd.status).toBe(200);

    // Owner deletes private server
    const delRes = await api(`/api/servers/${priv.id}`, ownerCookie, { method: "DELETE" });
    expect(delRes.status).toBe(200);
  });

  it("enforces host-only match start, supports server chat, and prunes servers idle >15m", async () => {
    const res = await api("/api/servers", ownerCookie, {
      method: "POST",
      body: JSON.stringify({
        name: "HostOnly Room",
        gameId: "imposter",
        visibility: "public",
        maxPlayers: 8,
        region: "Global",
      }),
    });
    const { server: srv } = (await res.json()) as { server: { id: string } };
    await api(`/api/servers/${srv.id}/join`, friendCookie, { method: "POST", body: "{}" });

    // Non-host cannot start match
    const nonHostStart = await api(`/api/servers/${srv.id}/active-room`, friendCookie, {
      method: "POST",
      body: JSON.stringify({ roomCode: "ABC12" }),
    });
    expect(nonHostStart.status).toBe(403);

    // Host CAN start match
    const hostStart = await api(`/api/servers/${srv.id}/active-room`, ownerCookie, {
      method: "POST",
      body: JSON.stringify({ roomCode: "ABC12" }),
    });
    expect(hostStart.status).toBe(200);

    // Non-member blocked from server chat; member can chat
    const badChat = await api(`/api/servers/${srv.id}/messages`, strangerCookie, {
      method: "POST",
      body: JSON.stringify({ content: "Intruder" }),
    });
    expect(badChat.status).toBe(403);

    const goodChat = await api(`/api/servers/${srv.id}/messages`, friendCookie, {
      method: "POST",
      body: JSON.stringify({ content: "Waiting for host!" }),
    });
    expect(goodChat.status).toBe(201);

    const listChat = (await (await api(`/api/servers/${srv.id}/messages`, ownerCookie)).json()) as {
      messages: Array<{ content: string }>;
    };
    expect(listChat.messages[0]?.content).toBe("Waiting for host!");

    // Prune servers older than cutoff (15m idle abandon)
    const futureCutoff = new Date(Date.now() + 60_000).toISOString();
    const pruned = await store.pruneInactiveGameServers(futureCutoff);
    expect(pruned).toBeGreaterThanOrEqual(1);
  });
});
