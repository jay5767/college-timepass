import express from "express";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import { MemoryDataStore } from "../db/memoryStore.js";
import type { AuthConfig } from "../auth/config.js";
import { CSRF_COOKIE_NAME, USER_COOKIE_NAME, sha256WithSecret } from "../auth/crypto.js";
import { createGroupChatRouter } from "./chatRoutes.js";

function makeTestConfig(): AuthConfig {
  return {
    environment: "test",
    isProd: false,
    sessionSecret: "test-secret-key-for-group-chat-vitest",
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

describe("Group Chat API", () => {
  const store = new MemoryDataStore();
  const cfg = makeTestConfig();
  let server: Server;
  let baseUrl = "";

  let ownerId = "";
  let memberId = "";
  let outsiderId = "";
  let groupId = "";
  let otherGroupId = "";
  let ownerCookie = "";
  let memberCookie = "";
  let outsiderCookie = "";
  const csrfToken = "test-csrf-token-gchat-123";
  const emitted: Array<{ groupId: string; event: string }> = [];

  async function makeSessionCookie(userId: string): Promise<string> {
    const rawToken = `tok-${userId}`;
    const tokenHash = sha256WithSecret(rawToken, cfg.sessionSecret);
    await store.createSession(userId, tokenHash, new Date(Date.now() + 3600_000).toISOString());
    return `${USER_COOKIE_NAME}=${encodeURIComponent(rawToken)}; ${CSRF_COOKIE_NAME}=${csrfToken}`;
  }

  beforeAll(async () => {
    const owner = await store.createUser({ email: "c_owner@example.com", displayName: "ChatOwner" });
    const member = await store.createUser({ email: "c_member@example.com", displayName: "ChatMember" });
    const outsider = await store.createUser({ email: "c_out@example.com", displayName: "ChatOutsider" });
    ownerId = owner.id;
    memberId = member.id;
    outsiderId = outsider.id;

    const g1 = await store.createGroup({
      name: "Alpha Guild",
      description: "Main chat",
      iconKey: "shield",
      visibility: "private",
      ownerId,
    });
    groupId = g1.id;
    await store.addGroupMember(groupId, memberId, "member");

    const g2 = await store.createGroup({
      name: "Beta Guild",
      description: "Other chat",
      iconKey: "flame",
      visibility: "public",
      ownerId: outsiderId,
    });
    otherGroupId = g2.id;

    ownerCookie = await makeSessionCookie(ownerId);
    memberCookie = await makeSessionCookie(memberId);
    outsiderCookie = await makeSessionCookie(outsiderId);

    const app = express();
    app.use(express.json());
    app.use(
      createGroupChatRouter({
        store,
        getConfig: () => cfg,
        emitGroupChatEvent: (gid, event) => {
          emitted.push({ groupId: gid, event });
        },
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

  it("blocks non-members from reading or sending messages", async () => {
    const readRes = await api(`/api/groups/${groupId}/messages`, outsiderCookie);
    expect(readRes.status).toBe(403);

    const sendRes = await api(`/api/groups/${groupId}/messages`, outsiderCookie, {
      method: "POST",
      body: JSON.stringify({ content: "Sneak in" }),
    });
    expect(sendRes.status).toBe(403);
  });

  it("supports sending, replying, editing, reacting, permission checks, and deleting", async () => {
    // Reject oversized message
    const tooLong = await api(`/api/groups/${groupId}/messages`, memberCookie, {
      method: "POST",
      body: JSON.stringify({ content: "x".repeat(2005) }),
    });
    expect(tooLong.status).toBe(400);

    // Member sends message
    const send1 = await api(`/api/groups/${groupId}/messages`, memberCookie, {
      method: "POST",
      body: JSON.stringify({ content: "Hello **squad**!" }),
    });
    expect(send1.status).toBe(201);
    const msg1 = ((await send1.json()) as { message: { id: string; content: string } }).message;
    expect(emitted.some((e) => e.groupId === groupId && e.event === "group_chat:message")).toBe(true);

    // Owner replies to msg1
    const send2 = await api(`/api/groups/${groupId}/messages`, ownerCookie, {
      method: "POST",
      body: JSON.stringify({ content: "Ready to play!", replyToId: msg1.id }),
    });
    expect(send2.status).toBe(201);
    const msg2 = ((await send2.json()) as { message: { id: string; replyTo: { id: string } | null } }).message;
    expect(msg2.replyTo?.id).toBe(msg1.id);

    // Cross-group reply rejected
    const otherMsg = await store.createGroupMessage({
      groupId: otherGroupId,
      senderId: outsiderId,
      content: "Beta message",
    });
    const crossReply = await api(`/api/groups/${groupId}/messages`, memberCookie, {
      method: "POST",
      body: JSON.stringify({ content: "Cross", replyToId: otherMsg.id }),
    });
    expect(crossReply.status).toBe(400);

    // Owner cannot edit member's message
    const badEdit = await api(`/api/groups/${groupId}/messages/${msg1.id}`, ownerCookie, {
      method: "PATCH",
      body: JSON.stringify({ content: "Edited by owner" }),
    });
    expect(badEdit.status).toBe(403);

    // Member edits own message
    const goodEdit = await api(`/api/groups/${groupId}/messages/${msg1.id}`, memberCookie, {
      method: "PATCH",
      body: JSON.stringify({ content: "Hello **Ragnarok**!" }),
    });
    expect(goodEdit.status).toBe(200);

    // Toggle emoji reaction
    const reactRes = await api(`/api/groups/${groupId}/messages/${msg1.id}/reactions`, ownerCookie, {
      method: "POST",
      body: JSON.stringify({ emoji: "🔥" }),
    });
    expect(reactRes.status).toBe(200);
    const reactData = (await reactRes.json()) as { reactions: Array<{ emoji: string; count: number }> };
    expect(reactData.reactions[0]).toMatchObject({ emoji: "🔥", count: 1 });

    // Member cannot delete owner's message, but owner CAN delete member's message
    const badDel = await api(`/api/groups/${groupId}/messages/${msg2.id}`, memberCookie, {
      method: "DELETE",
    });
    expect(badDel.status).toBe(403);

    const ownerDel = await api(`/api/groups/${groupId}/messages/${msg1.id}`, ownerCookie, {
      method: "DELETE",
    });
    expect(ownerDel.status).toBe(200);

    const listRes = await api(`/api/groups/${groupId}/messages`, memberCookie);
    const listData = (await listRes.json()) as { messages: Array<{ id: string }> };
    expect(listData.messages.some((m) => m.id === msg1.id)).toBe(false);
    expect(listData.messages.some((m) => m.id === msg2.id)).toBe(true);
  });
});
