import { afterAll, beforeAll, describe, expect, it } from "vitest";
import express from "express";
import http from "node:http";
import { MemoryDataStore } from "../db/memoryStore.js";
import type { AuthConfig } from "../auth/config.js";
import { USER_COOKIE_NAME, sha256WithSecret } from "../auth/crypto.js";
import { createLeaderboardRouter } from "./routes.js";

const testConfig: AuthConfig = {
  environment: "test",
  isProd: false,
  sessionSecret: "test-leaderboard-secret-32chars!!",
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

describe("Global & Game-Specific Leaderboard API", () => {
  let store: MemoryDataStore;
  let server: http.Server;
  let baseUrl = "";
  let aliceId = "";
  let bobId = "";
  let aliceCookie = "";

  beforeAll(async () => {
    store = new MemoryDataStore();
    await store.init();

    const app = express();
    app.use(express.json());
    app.use(createLeaderboardRouter({ store, getConfig: () => testConfig }));

    await new Promise<void>((resolve) => {
      server = app.listen(0, () => {
        const addr = server.address();
        if (addr && typeof addr === "object") {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });

    const alice = await store.createUser({ email: "alice@lb.test", displayName: "Alice" });
    const bob = await store.createUser({ email: "bob@lb.test", displayName: "Bob" });
    aliceId = alice.id;
    bobId = bob.id;

    const token = "alice-lb-session-token";
    await store.createSession(
      alice.id,
      sha256WithSecret(token, testConfig.sessionSecret),
      new Date(Date.now() + 86_400_000).toISOString()
    );
    aliceCookie = `${USER_COOKIE_NAME}=${token}`;

    const now = Date.now();
    await store.recordMatch({
      roomId: "R1",
      gameType: "carrom",
      startedAt: new Date(now - 10 * 86_400_000).toISOString(),
      endedAt: new Date(now - 10 * 86_400_000 + 60_000).toISOString(),
      players: [
        { userId: bobId, guestName: "Bob", score: 50, placement: 1, result: "win" },
        { userId: aliceId, guestName: "Alice", score: 20, placement: 2, result: "loss" },
        { userId: null, guestName: "GuestGuy", score: 10, placement: 3, result: "loss" },
      ],
    });

    await store.recordMatch({
      roomId: "R2",
      gameType: "imposter",
      startedAt: new Date(now - 3_600_000).toISOString(),
      endedAt: new Date(now - 3_500_000).toISOString(),
      players: [
        { userId: aliceId, guestName: "Alice", score: 100, placement: 1, result: "win" },
        { userId: bobId, guestName: "Bob", score: 40, placement: 2, result: "loss" },
      ],
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it("ranks authenticated players from verified matches, excludes guests, and filters by game & period", async () => {
    const res = await fetch(`${baseUrl}/api/leaderboard?game=all&period=all`, {
      headers: { Cookie: aliceCookie },
    });
    expect(res.status).toBe(200);
    const data = (await res.json()) as {
      ok: boolean;
      entries: Array<{ rank: number; userId: string; displayName: string; wins: number; gamesPlayed: number }>;
      myRank: { rank: number; gamesRankedIn: number; rankDelta: number | null };
    };
    expect(data.ok).toBe(true);
    expect(data.entries.every((e) => e.displayName !== "GuestGuy")).toBe(true);
    expect(data.entries).toHaveLength(2);
    expect(data.entries[0].userId).toBe(aliceId);
    expect(data.entries[0].rank).toBe(1);
    expect(data.myRank.rank).toBe(1);
    expect(data.myRank.gamesRankedIn).toBe(2);
    expect(data.myRank.rankDelta).toBe(1);

    const carromRes = await fetch(`${baseUrl}/api/leaderboard?game=carrom&period=all`);
    const carromJson = (await carromRes.json()) as { entries: Array<{ userId: string }> };
    expect(carromJson.entries[0].userId).toBe(bobId);

    const dailyRes = await fetch(`${baseUrl}/api/leaderboard?game=carrom&period=daily`);
    const dailyJson = (await dailyRes.json()) as { entries: unknown[] };
    expect(dailyJson.entries).toHaveLength(0);
  });

  it("serves public player profile stats without exposing email/PII", async () => {
    const res = await fetch(`${baseUrl}/api/players/${aliceId}/profile`);
    expect(res.status).toBe(200);
    const data = (await res.json()) as {
      ok: boolean;
      user: Record<string, unknown>;
      totals: { wins: number; gamesPlayed: number; globalRank: number };
      gameStats: Array<{ gameType: string }>;
      recentMatches: unknown[];
    };
    expect(data.ok).toBe(true);
    expect(data.user.displayName).toBe("Alice");
    expect(data.user.email).toBeUndefined();
    expect(data.totals.wins).toBe(1);
    expect(data.totals.gamesPlayed).toBe(2);
    expect(data.totals.globalRank).toBe(1);
    expect(data.gameStats.length).toBe(2);
    expect(data.recentMatches.length).toBe(2);
  });
});
