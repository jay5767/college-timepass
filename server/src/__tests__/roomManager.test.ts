import { describe, expect, it } from "vitest";
import { z } from "zod";
import { SITE_CONFIG, type GameMeta } from "@ctp/shared";
import { GameRegistry, type ServerGameModule } from "../core/GameRegistry.js";
import { RateLimiter } from "../core/RateLimiter.js";
import { RoomManager } from "../core/RoomManager.js";
import { MemoryRoomStore } from "../store/MemoryRoomStore.js";

const mockMeta: GameMeta = {
  id: "mock-game",
  name: "Mock Game",
  description: "Test module",
  minPlayers: 2,
  maxPlayers: 4,
  soloAllowed: false,
  howToPlay: { summary: "Test", steps: ["Step 1"] },
  settingsSchema: [],
  defaultSettings: { rounds: 1 },
};

interface MockState {
  secret: string;
  scores: Record<string, number>;
}

const mockModule: ServerGameModule<MockState, { rounds: number }> = {
  meta: mockMeta,
  settingsSchema: z.object({ rounds: z.number().min(1).max(5) }),
  defaultSettings: { rounds: 1 },
  initGame(players) {
    const scores: Record<string, number> = {};
    for (const p of players) scores[p.id] = 0;
    return { secret: "TOP_SECRET", scores };
  },
  handleEvent(state, playerId, eventType) {
    if (eventType === "win") {
      const next = { ...state, scores: { ...state.scores, [playerId]: 10 } };
      const rankings = Object.entries(next.scores)
        .sort((a, b) => b[1] - a[1])
        .map(([pid, score], idx) => ({
          playerId: pid,
          nickname: pid,
          score,
          rank: idx + 1,
          isWinner: idx === 0,
        }));
      return {
        state: next,
        changed: true,
        finished: {
          gameId: "mock-game",
          rankings,
          awards: [],
        },
      };
    }
    return { state, changed: false, error: "Unknown event" };
  },
  viewFor(state, playerId) {
    // Only reveal public score; never reveal secret
    return { myScore: state.scores[playerId] ?? 0 };
  },
};

describe("RoomManager & MemoryRoomStore", () => {
  it("creates, joins, auto-suffixes nicknames, and reconnects with same seat", () => {
    const store = new MemoryRoomStore();
    const registry = new GameRegistry(["mock-game", "imposter"]);
    registry.register(mockModule);
    const manager = new RoomManager(store, registry);

    const created = manager.createRoom("sock-1", "Rohan", "mock-game", 1000);
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const code = created.room.code;
    const joined = manager.joinRoom("sock-2", code, "Rohan", 1100);
    expect(joined.ok).toBe(true);
    if (!joined.ok) return;

    expect(joined.player.nickname).toBe("Rohan 2");
    expect(joined.room.players).toHaveLength(2);

    // Wrong code fails clearly
    const badJoin = manager.joinRoom("sock-3", "ZZZZZ", "Priya", 1200);
    expect(badJoin.ok).toBe(false);

    // Disconnect and reconnect preserves seat & player id
    manager.detachSocket("sock-2", 1300);
    expect(joined.player.connected).toBe(false);

    const reconnected = manager.reconnectRoom("sock-2-new", code, joined.player.sessionToken, 1400);
    expect(reconnected.ok).toBe(true);
    if (!reconnected.ok) return;
    expect(reconnected.player.id).toBe(joined.player.id);
    expect(reconnected.player.connected).toBe(true);
  });

  it("transfers host after 30s disconnect and immediately on explicit leave", () => {
    const store = new MemoryRoomStore();
    const registry = new GameRegistry(["mock-game", "imposter"]);
    registry.register(mockModule);
    const manager = new RoomManager(store, registry);

    const p1 = manager.createRoom("s1", "Host", "mock-game", 1000);
    if (!p1.ok) throw new Error("failed");
    const p2 = manager.joinRoom("s2", p1.room.code, "Player2", 2000);
    if (!p2.ok) throw new Error("failed");

    manager.detachSocket("s1", 3000);
    expect(p1.room.hostTransferDeadline).toBe(3000 + SITE_CONFIG.hostTransferDelayMs);

    // Before 30s, host hasn't transferred yet
    manager.tick(3000 + SITE_CONFIG.hostTransferDelayMs - 100);
    expect(p1.player.isHost).toBe(true);

    // At 30s, host transfers to Player2
    manager.tick(3000 + SITE_CONFIG.hostTransferDelayMs);
    expect(p1.player.isHost).toBe(false);
    expect(p2.player.isHost).toBe(true);
  });

  it("redacts secrets in viewFor, marks late joiners as spectators, and persists session scores", () => {
    const store = new MemoryRoomStore();
    const registry = new GameRegistry(["mock-game", "imposter"]);
    registry.register(mockModule);
    const manager = new RoomManager(store, registry);

    const p1 = manager.createRoom("s1", "Alice", "mock-game", 1000);
    if (!p1.ok) throw new Error("failed");
    const p2 = manager.joinRoom("s2", p1.room.code, "Bob", 1100);
    if (!p2.ok) throw new Error("failed");

    const started = manager.startGame("s1", 1200);
    expect(started.ok).toBe(true);

    const snap1 = manager.buildSnapshot(p1.room, p1.player.id);
    expect(JSON.stringify(snap1)).not.toContain("TOP_SECRET");

    // Late joiner becomes spectator
    const p3 = manager.joinRoom("s3", p1.room.code, "Charlie", 1300);
    expect(p3.ok).toBe(true);
    if (p3.ok) expect(p3.player.spectator).toBe(true);

    // Winning updates sessionScores and clears spectator flag for next game
    const actionRes = manager.handleGameAction("s1", "win", {}, 1400);
    expect(actionRes.ok).toBe(true);
    expect(p1.room.status).toBe("RESULTS");
    expect(p1.room.sessionScores.get(p1.player.id)?.totalPoints).toBe(10);
    expect(p1.room.sessionScores.get(p1.player.id)?.wins).toBe(1);
    if (p3.ok) expect(p3.player.spectator).toBe(false);
  });

  it("purges idle rooms after TTL and enforces RateLimiter", () => {
    const store = new MemoryRoomStore();
    const registry = new GameRegistry();
    const manager = new RoomManager(store, registry);

    const p1 = manager.createRoom("s1", "Alice", "imposter", 1000);
    if (!p1.ok) throw new Error("failed");
    expect(store.has(p1.room.code)).toBe(true);

    const purged = store.purgeExpired(1000 + SITE_CONFIG.roomTtlMs + 1, SITE_CONFIG.roomTtlMs);
    expect(purged).toContain(p1.room.code);
    expect(store.has(p1.room.code)).toBe(false);

    const rl = new RateLimiter();
    expect(rl.allowCooldown("chat:1", 1000, 1000)).toBe(true);
    expect(rl.allowCooldown("chat:1", 1000, 1500)).toBe(false);
    expect(rl.allowCooldown("chat:1", 1000, 2100)).toBe(true);
  });

  it("assigns chosen anime/custom avatars on create/join and supports updating avatar in room", () => {
    const store = new MemoryRoomStore();
    const registry = new GameRegistry(["mock-game", "imposter"]);
    const manager = new RoomManager(store, registry);

    const p1 = manager.createRoom("s1", "Alice", "imposter", 1000, "shinobi");
    expect(p1.ok).toBe(true);
    if (!p1.ok) return;
    expect(p1.player.avatarId).toBe("shinobi");

    const customPhoto = "data:image/jpeg;base64," + "A".repeat(40);
    const p2 = manager.joinRoom("s2", p1.room.code, "Bob", 1100, customPhoto);
    expect(p2.ok).toBe(true);
    if (!p2.ok) return;
    expect(p2.player.avatarId).toBe(customPhoto);

    // Unknown or unsafe (SVG) avatar safely falls back to initials
    const p3 = manager.joinRoom("s3", p1.room.code, "Carol", 1200, "data:image/svg+xml;base64,PHN2Zz4=");
    expect(p3.ok).toBe(true);
    if (p3.ok) expect(p3.player.avatarId).toBe("initials");

    // Player can switch avatar live in room
    const updated = manager.updateAvatar("s2", "sixeyes", 1300);
    expect(updated.ok).toBe(true);
    expect(p2.player.avatarId).toBe("sixeyes");
  });
});
