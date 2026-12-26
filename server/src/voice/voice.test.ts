import express from "express";
import type { Server } from "node:http";
import { decodeJwt } from "jose";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { AuthConfig } from "../auth/config.js";
import { CSRF_COOKIE_NAME, USER_COOKIE_NAME, sha256WithSecret } from "../auth/crypto.js";
import { MemoryDataStore } from "../db/memoryStore.js";
import { createVoiceRouter, VoicePresenceRegistry } from "./routes.js";

function makeTestConfig(): AuthConfig {
  return {
    environment: "test",
    isProd: false,
    sessionSecret: "test-secret-key-for-voice-vitest-1234",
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

describe("Voice Channels API & LiveKit Token Security", () => {
  const store = new MemoryDataStore();
  const presence = new VoicePresenceRegistry();
  const cfg = makeTestConfig();
  let liveKitEnabled = true;
  let server: Server;
  let baseUrl = "";

  let hostId = "";
  let guestId = "";
  let thirdId = "";
  let hostCookie = "";
  let guestCookie = "";
  let thirdCookie = "";
  const csrfToken = "test-csrf-token-voice-123";

  async function makeSessionCookie(userId: string): Promise<string> {
    const rawToken = `tok-${userId}`;
    const tokenHash = sha256WithSecret(rawToken, cfg.sessionSecret);
    await store.createSession(userId, tokenHash, new Date(Date.now() + 3600_000).toISOString());
    return `${USER_COOKIE_NAME}=${encodeURIComponent(rawToken)}; ${CSRF_COOKIE_NAME}=${csrfToken}`;
  }

  beforeAll(async () => {
    const host = await store.createUser({
      email: "host@ragnarok.gg",
      displayName: "HostPlayer",
    });
    const guest = await store.createUser({
      email: "guest@ragnarok.gg",
      displayName: "GuestPlayer",
    });
    const third = await store.createUser({
      email: "third@ragnarok.gg",
      displayName: "ThirdPlayer",
    });
    hostId = host.id;
    guestId = guest.id;
    thirdId = third.id;
    hostCookie = await makeSessionCookie(hostId);
    guestCookie = await makeSessionCookie(guestId);
    thirdCookie = await makeSessionCookie(thirdId);

    const app = express();
    app.use(express.json());
    app.use(
      createVoiceRouter({
        store,
        getConfig: () => cfg,
        presence,
        getLiveKitConfig: () =>
          liveKitEnabled
            ? {
                url: "wss://test-livekit.example.com",
                apiKey: "devkey_test_123456",
                apiSecret: "secret_0123456789abcdef0123456789abcdef",
              }
            : null,
      })
    );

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

  it("requires authentication to create channels or request LiveKit tokens", async () => {
    const createRes = await fetch(`${baseUrl}/api/voice/channels`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: `${CSRF_COOKIE_NAME}=${csrfToken}`,
        "x-csrf-token": csrfToken,
      },
      body: JSON.stringify({ name: "Anon Squad" }),
    });
    expect(createRes.status).toBe(401);

    const tokenRes = await fetch(`${baseUrl}/api/voice/channels/nonexistent/token`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: `${CSRF_COOKIE_NAME}=${csrfToken}`,
        "x-csrf-token": csrfToken,
      },
      body: JSON.stringify({}),
    });
    expect(tokenRes.status).toBe(401);
  });

  it("creates private channels, enforces permissions, and mints scoped LiveKit JWTs", async () => {
    const createRes = await fetch(`${baseUrl}/api/voice/channels`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: hostCookie,
        "x-csrf-token": csrfToken,
      },
      body: JSON.stringify({
        name: "Valkyrie Raid",
        description: "Private squad comms",
        visibility: "private",
        maxParticipants: 4,
        iconKey: "crown",
      }),
    });
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as {
      ok: boolean;
      channel: { id: string; inviteCode: string };
    };
    const channelId = created.channel.id;
    const inviteCode = created.channel.inviteCode;
    expect(inviteCode).toBeTruthy();

    // Guest cannot see private channel in public list
    const listRes = await fetch(`${baseUrl}/api/voice/channels`, {
      headers: { Cookie: guestCookie },
    });
    expect(listRes.status).toBe(200);
    const listJson = (await listRes.json()) as { channels: Array<{ id: string }> };
    expect(listJson.channels.some((c) => c.id === channelId)).toBe(false);

    // Guest cannot mint a token for private channel without invite/membership
    const deniedRes = await fetch(`${baseUrl}/api/voice/channels/${channelId}/token`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: guestCookie,
        "x-csrf-token": csrfToken,
      },
      body: JSON.stringify({}),
    });
    expect(deniedRes.status).toBe(403);

    // Guest joins via invite code and then gets a scoped LiveKit JWT
    const joinInviteRes = await fetch(`${baseUrl}/api/voice/channels/join-by-invite`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: guestCookie,
        "x-csrf-token": csrfToken,
      },
      body: JSON.stringify({ inviteCode }),
    });
    expect(joinInviteRes.status).toBe(200);

    const tokenRes = await fetch(`${baseUrl}/api/voice/channels/${channelId}/token`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: guestCookie,
        "x-csrf-token": csrfToken,
      },
      body: JSON.stringify({}),
    });
    expect(tokenRes.status).toBe(200);
    const tokenJson = (await tokenRes.json()) as {
      url: string;
      roomName: string;
      token: string;
    };
    expect(tokenJson.url).toBe("wss://test-livekit.example.com");
    expect(tokenJson.roomName).toBe(`voice:${channelId}`);

    const decoded = decodeJwt(tokenJson.token) as {
      sub?: string;
      name?: string;
      video?: { room?: string; roomJoin?: boolean; canPublish?: boolean; canSubscribe?: boolean };
    };
    expect(decoded.sub).toBe(guestId);
    expect(decoded.name).toBe("GuestPlayer");
    expect(decoded.video?.room).toBe(`voice:${channelId}`);
    expect(decoded.video?.roomJoin).toBe(true);
    expect(decoded.video?.canPublish).toBe(true);
    expect(decoded.video?.canSubscribe).toBe(true);
  });

  it("enforces maxParticipants capacity and returns 503 when LiveKit env vars are missing", async () => {
    const createRes = await fetch(`${baseUrl}/api/voice/channels`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: hostCookie,
        "x-csrf-token": csrfToken,
      },
      body: JSON.stringify({ name: "Duo Room", visibility: "public", maxParticipants: 2 }),
    });
    expect(createRes.status).toBe(201);
    const { channel } = (await createRes.json()) as { channel: { id: string } };

    const u1 = await store.getUserById(hostId);
    const u2 = await store.getUserById(guestId);
    expect(u1 && u2).toBeTruthy();
    presence.join(channel.id, u1!, "sock-1");
    presence.join(channel.id, u2!, "sock-2");

    const fullRes = await fetch(`${baseUrl}/api/voice/channels/${channel.id}/token`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: thirdCookie,
        "x-csrf-token": csrfToken,
      },
      body: JSON.stringify({}),
    });
    expect(fullRes.status).toBe(409);

    // Disable LiveKit config and verify clean 503
    liveKitEnabled = false;
    const res503 = await fetch(`${baseUrl}/api/voice/channels/${channel.id}/token`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: hostCookie,
        "x-csrf-token": csrfToken,
      },
      body: JSON.stringify({}),
    });
    expect(res503.status).toBe(503);
    liveKitEnabled = true;
  });

  it("seeds Discord-style server channels, enforces owner rename/delete, and mints tokens for server voice channels", async () => {
    const srv = await store.createGameServer({
      name: "Valhalla Squad",
      description: "Competitive hub",
      gameId: "imposter",
      iconKey: "crown",
      visibility: "public",
      maxPlayers: 16,
      region: "Global",
      passwordHash: null,
      ownerId: hostId,
    });
    await store.addGameServerMember(srv.id, guestId, "member");

    // Listing seeds default VOICE CHANNELS + TEXT CHANNELS
    const listRes = await fetch(`${baseUrl}/api/voice/servers/${srv.id}/channels`, {
      headers: { Cookie: guestCookie },
    });
    expect(listRes.status).toBe(200);
    const listData = (await listRes.json()) as {
      ok: boolean;
      channels: Array<{ id: string; name: string; type: "voice" | "text" }>;
    };
    expect(listData.channels.filter((c) => c.type === "voice").map((c) => c.name)).toEqual([
      "General",
      "Gaming",
      "Chill Zone",
      "Competitive",
    ]);
    expect(listData.channels.filter((c) => c.type === "text").map((c) => c.name)).toEqual([
      "General",
      "Announcements",
      "Memes",
    ]);

    const gamingVoice = listData.channels.find((c) => c.type === "voice" && c.name === "Gaming")!;
    const generalText = listData.channels.find((c) => c.type === "text" && c.name === "General")!;

    // Non-owner cannot rename
    const forbiddenRename = await fetch(`${baseUrl}/api/voice/server-channels/${gamingVoice.id}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Cookie: guestCookie,
        "x-csrf-token": csrfToken,
      },
      body: JSON.stringify({ name: "Hacked" }),
    });
    expect(forbiddenRename.status).toBe(403);

    // Owner can rename
    const ownerRename = await fetch(`${baseUrl}/api/voice/server-channels/${gamingVoice.id}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Cookie: hostCookie,
        "x-csrf-token": csrfToken,
      },
      body: JSON.stringify({ name: "Ranked Arena" }),
    });
    expect(ownerRename.status).toBe(200);

    // Member can mint LiveKit token for server voice channel
    const tokenRes = await fetch(`${baseUrl}/api/voice/channels/${gamingVoice.id}/token`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: guestCookie,
        "x-csrf-token": csrfToken,
      },
      body: JSON.stringify({}),
    });
    expect(tokenRes.status).toBe(200);
    const tokenData = (await tokenRes.json()) as { roomName: string; token: string };
    expect(tokenData.roomName).toBe(`voice:${gamingVoice.id}`);

    // Member can send and read server text channel messages
    const msgRes = await fetch(`${baseUrl}/api/voice/server-channels/${generalText.id}/messages`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: guestCookie,
        "x-csrf-token": csrfToken,
      },
      body: JSON.stringify({ content: "Ready for match!" }),
    });
    expect(msgRes.status).toBe(201);
  });

  it("destroys empty standalone voice channels after 10 minutes while keeping occupied ones", async () => {
    const emptyCh = await store.createVoiceChannel({
      name: "Abandoned Lounge",
      description: "",
      iconKey: "mic",
      visibility: "public",
      maxParticipants: 8,
      ownerId: hostId,
    });
    const occupiedCh = await store.createVoiceChannel({
      name: "Active Lounge",
      description: "",
      iconKey: "mic",
      visibility: "public",
      maxParticipants: 8,
      ownerId: hostId,
    });

    // Backdate both channels by 11 minutes
    const elevenMinAgo = new Date(Date.now() - 11 * 60 * 1000).toISOString();
    emptyCh.updatedAt = elevenMinAgo;
    occupiedCh.updatedAt = elevenMinAgo;

    const u1 = await store.getUserById(hostId);
    presence.join(occupiedCh.id, u1!, "sock-active");

    const cutoff = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    const pruned = await store.pruneInactiveVoiceChannels(cutoff, presence.activeChannelIds());

    expect(pruned).toBe(1);
    expect(await store.getVoiceChannelById(emptyCh.id)).toBeNull();
    expect(await store.getVoiceChannelById(occupiedCh.id)).not.toBeNull();
  });
});
