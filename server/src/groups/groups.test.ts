import express from "express";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { MemoryDataStore } from "../db/memoryStore.js";
import type { AuthConfig } from "../auth/config.js";
import { CSRF_COOKIE_NAME, USER_COOKIE_NAME, sha256WithSecret } from "../auth/crypto.js";
import { createGroupsRouter } from "./routes.js";

function makeTestConfig(): AuthConfig {
  return {
    environment: "test",
    isProd: false,
    sessionSecret: "test-secret-key-for-groups-vitest",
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

describe("Groups & Communities API", () => {
  const store = new MemoryDataStore();
  const cfg = makeTestConfig();
  const onlineIds = new Set<string>();
  let server: Server;
  let baseUrl = "";

  let ownerId = "";
  let friendId = "";
  let outsiderId = "";
  let ownerCookie = "";
  let friendCookie = "";
  let outsiderCookie = "";
  const csrfToken = "test-csrf-token-groups-123";

  async function makeSessionCookie(userId: string): Promise<string> {
    const rawToken = `tok-${userId}`;
    const tokenHash = sha256WithSecret(rawToken, cfg.sessionSecret);
    await store.createSession(userId, tokenHash, new Date(Date.now() + 3600_000).toISOString());
    return `${USER_COOKIE_NAME}=${encodeURIComponent(rawToken)}; ${CSRF_COOKIE_NAME}=${csrfToken}`;
  }

  beforeAll(async () => {
    const owner = await store.createUser({ email: "owner@example.com", displayName: "GuildMaster" });
    const friend = await store.createUser({ email: "friend@example.com", displayName: "RaidBuddy" });
    const outsider = await store.createUser({ email: "outsider@example.com", displayName: "Wanderer" });
    ownerId = owner.id;
    friendId = friend.id;
    outsiderId = outsider.id;
    onlineIds.add(ownerId);
    onlineIds.add(friendId);

    // Owner and friend are friends; outsider is not
    const req = await store.createFriendRequest(ownerId, friendId);
    await store.acceptFriendRequest(req.id, friendId);

    ownerCookie = await makeSessionCookie(ownerId);
    friendCookie = await makeSessionCookie(friendId);
    outsiderCookie = await makeSessionCookie(outsiderId);

    const app = express();
    app.use(express.json());
    app.use(
      createGroupsRouter({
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

  it("creates public groups, joins, prevents duplicate membership, edits, and leaves", async () => {
    const createRes = await api("/api/groups", ownerCookie, {
      method: "POST",
      body: JSON.stringify({
        name: "Valkyrie Squad",
        description: "Nightly party games",
        iconKey: "swords",
        visibility: "public",
      }),
    });
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as { group: { id: string; inviteCode: string } };
    const gid = created.group.id;

    // Outsider discovers and joins public group
    const listRes = await api("/api/groups?q=Valkyrie", outsiderCookie);
    const listData = (await listRes.json()) as { discoverGroups: Array<{ id: string; memberCount: number }> };
    expect(listData.discoverGroups.some((g) => g.id === gid && g.memberCount === 1)).toBe(true);

    const joinRes = await api(`/api/groups/${gid}/join`, outsiderCookie, { method: "POST", body: "{}" });
    expect(joinRes.status).toBe(200);

    // Duplicate join rejected
    const dupJoin = await api(`/api/groups/${gid}/join`, outsiderCookie, { method: "POST", body: "{}" });
    expect(dupJoin.status).toBe(409);

    // Non-owner cannot edit
    const badEdit = await api(`/api/groups/${gid}`, outsiderCookie, {
      method: "PATCH",
      body: JSON.stringify({ name: "Hacked" }),
    });
    expect(badEdit.status).toBe(403);

    // Owner edits group
    const goodEdit = await api(`/api/groups/${gid}`, ownerCookie, {
      method: "PATCH",
      body: JSON.stringify({ name: "Valkyrie Legends" }),
    });
    expect(goodEdit.status).toBe(200);

    // Member leaves
    const leaveRes = await api(`/api/groups/${gid}/leave`, outsiderCookie, { method: "POST" });
    expect(leaveRes.status).toBe(200);
  });

  it("handles private groups, friend invitations, invite links, join requests, and deletion", async () => {
    const createRes = await api("/api/groups", ownerCookie, {
      method: "POST",
      body: JSON.stringify({
        name: "Shadow Vault",
        description: "Invite-only",
        iconKey: "crown",
        visibility: "private",
      }),
    });
    const { group } = (await createRes.json()) as { group: { id: string; inviteCode: string } };
    const gid = group.id;

    // Non-friend invite rejected
    const badInv = await api(`/api/groups/${gid}/invite`, ownerCookie, {
      method: "POST",
      body: JSON.stringify({ targetUserId: outsiderId }),
    });
    expect(badInv.status).toBe(403);

    // Invite friend, duplicate prevented, friend accepts
    const invRes = await api(`/api/groups/${gid}/invite`, ownerCookie, {
      method: "POST",
      body: JSON.stringify({ targetUserId: friendId }),
    });
    expect(invRes.status).toBe(201);
    const invData = (await invRes.json()) as { invitation: { id: string } };

    const dupInv = await api(`/api/groups/${gid}/invite`, ownerCookie, {
      method: "POST",
      body: JSON.stringify({ targetUserId: friendId }),
    });
    expect(dupInv.status).toBe(409);

    const accInv = await api(`/api/groups/invitations/${invData.invitation.id}/accept`, friendCookie, {
      method: "POST",
    });
    expect(accInv.status).toBe(200);

    // Outsider cannot direct-join private group without invite code, but can join WITH valid inviteCode
    const denied = await api(`/api/groups/${gid}/join`, outsiderCookie, { method: "POST", body: "{}" });
    expect(denied.status).toBe(403);

    const linkJoin = await api(`/api/groups/${gid}/join`, outsiderCookie, {
      method: "POST",
      body: JSON.stringify({ inviteCode: group.inviteCode }),
    });
    expect(linkJoin.status).toBe(200);

    // Owner removes outsider
    const kickRes = await api(`/api/groups/${gid}/members/${outsiderId}`, ownerCookie, { method: "DELETE" });
    expect(kickRes.status).toBe(200);

    // Outsider requests to join private group and owner accepts
    const jrRes = await api(`/api/groups/${gid}/request-join`, outsiderCookie, { method: "POST" });
    expect(jrRes.status).toBe(201);
    const jrData = (await jrRes.json()) as { request: { id: string } };

    const accJr = await api(`/api/groups/${gid}/join-requests/${jrData.request.id}/accept`, ownerCookie, {
      method: "POST",
    });
    expect(accJr.status).toBe(200);

    // Owner deletes group
    const delRes = await api(`/api/groups/${gid}`, ownerCookie, { method: "DELETE" });
    expect(delRes.status).toBe(200);
  });
});
