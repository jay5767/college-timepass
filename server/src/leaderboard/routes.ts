import express, { type Request, type Response, type Router } from "express";
import { z } from "zod";
import type { AuthConfig } from "../auth/config.js";
import { resolveUserFromRequest } from "../auth/routes.js";
import type { IDataStore, LeaderboardPeriod } from "../db/types.js";

const querySchema = z.object({
  game: z.string().max(64).optional(),
  period: z.enum(["daily", "weekly", "monthly", "all"]).optional(),
  page: z.coerce.number().int().min(1).max(500).optional(),
  limit: z.coerce.number().int().min(1).max(50).optional(),
  search: z.string().max(64).optional(),
});

export function createLeaderboardRouter(opts: {
  store: IDataStore;
  getConfig: () => AuthConfig;
}): Router {
  const router = express.Router();
  const { store, getConfig } = opts;

  router.get("/api/leaderboard", async (req: Request, res: Response) => {
    const parsed = querySchema.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: "Invalid leaderboard query parameters." });
      return;
    }

    let viewerUserId: string | null = null;
    try {
      const user = await resolveUserFromRequest(req, store, getConfig());
      viewerUserId = user?.id ?? null;
    } catch {
      viewerUserId = null;
    }

    const result = await store.getLeaderboard({
      gameType: parsed.data.game ?? "all",
      period: (parsed.data.period ?? "all") as LeaderboardPeriod,
      page: parsed.data.page ?? 1,
      limit: parsed.data.limit ?? 20,
      search: parsed.data.search,
      viewerUserId,
    });

    res.json({ ok: true, ...result });
  });

  router.get("/api/players/:userId/profile", async (req: Request, res: Response) => {
    const userId = String(req.params.userId || "").trim();
    if (!userId || userId.length > 80) {
      res.status(400).json({ ok: false, error: "Invalid player ID." });
      return;
    }
    const profile = await store.getPublicPlayerProfile(userId);
    if (!profile) {
      res.status(404).json({ ok: false, error: "Player profile not found." });
      return;
    }
    res.json({ ok: true, ...profile });
  });

  router.get("/api/achievements", async (req: Request, res: Response) => {
    let userId: string | null = null;
    try {
      const user = await resolveUserFromRequest(req, store, getConfig());
      userId = user?.id ?? null;
    } catch {
      userId = null;
    }

    const matches = userId ? await store.listMatches(userId) : [];
    const friends = userId ? await store.listFriends(userId) : [];
    const groups = userId ? await store.listGroupsForUser(userId) : [];

    let totalMatches = 0;
    let totalWins = 0;
    let multiplayerWins = 0;
    let currentWinStreak = 0;
    let bestWinStreak = 0;
    let runningStreak = 0;
    const distinctGames = new Set<string>();
    const distinctPlayDays = new Set<string>();
    const winsByGame = new Map<string, number>();

    // Sort matches oldest -> newest for accurate streak & unlock date calculation
    const sortedMatches = [...matches].sort(
      (a, b) => Date.parse(a.endedAt) - Date.parse(b.endedAt)
    );
    const winDates: string[] = [];
    const matchDates: string[] = [];

    for (const m of sortedMatches) {
      const self = m.players.find((p) => p.userId === userId);
      if (!self) continue;
      totalMatches += 1;
      matchDates.push(m.endedAt);
      distinctGames.add(m.gameType);
      distinctPlayDays.add(m.endedAt.slice(0, 10));
      const isMulti = m.players.length >= 2;
      if (self.result === "win") {
        totalWins += 1;
        winDates.push(m.endedAt);
        if (isMulti) multiplayerWins += 1;
        winsByGame.set(m.gameType, (winsByGame.get(m.gameType) ?? 0) + 1);
        runningStreak += 1;
        if (runningStreak > bestWinStreak) bestWinStreak = runningStreak;
      } else {
        runningStreak = 0;
      }
    }
    currentWinStreak = runningStreak;

    const friendCount = friends.length;
    const groupCount = groups.length;

    const catalog = [
      {
        id: "first-victory",
        title: "First Victory",
        description: "Win your first multiplayer match.",
        category: "multiplayer",
        featured: true,
        accent: "gold",
        target: 1,
        progress: Math.min(1, multiplayerWins),
        xp: 100,
        unlockedAt: winDates[0] ?? null,
      },
      {
        id: "social-butterfly",
        title: "Social Butterfly",
        description: "Connect with 10 different friends.",
        category: "social",
        featured: true,
        accent: "blue",
        target: 10,
        progress: Math.min(10, friendCount),
        xp: 200,
        unlockedAt: friendCount >= 10 ? new Date().toISOString() : null,
      },
      {
        id: "game-master",
        title: "Game Master",
        description: "Win 50 multiplayer matches.",
        category: "multiplayer",
        featured: true,
        accent: "ember",
        target: 50,
        progress: Math.min(50, multiplayerWins),
        xp: 500,
        unlockedAt: multiplayerWins >= 50 ? (winDates[49] ?? null) : null,
      },
      {
        id: "rookie-gamer",
        title: "Rookie Gamer",
        description: "Play 5 matches.",
        category: "general",
        featured: false,
        accent: "blue",
        target: 5,
        progress: Math.min(5, totalMatches),
        xp: 100,
        unlockedAt: totalMatches >= 5 ? (matchDates[4] ?? null) : null,
      },
      {
        id: "team-player",
        title: "Team Player",
        description: "Connect with 5 friends on RAGNAROK.",
        category: "social",
        featured: false,
        accent: "gold",
        target: 5,
        progress: Math.min(5, friendCount),
        xp: 150,
        unlockedAt: friendCount >= 5 ? new Date().toISOString() : null,
      },
      {
        id: "champion",
        title: "Champion",
        description: "Win 25 matches.",
        category: "multiplayer",
        featured: false,
        accent: "gold",
        target: 25,
        progress: Math.min(25, totalWins),
        xp: 300,
        unlockedAt: totalWins >= 25 ? (winDates[24] ?? null) : null,
      },
      {
        id: "daily-player",
        title: "Daily Player",
        description: "Play on 7 different days.",
        category: "general",
        featured: false,
        accent: "blue",
        target: 7,
        progress: Math.min(7, distinctPlayDays.size),
        xp: 200,
        unlockedAt: distinctPlayDays.size >= 7 ? (matchDates[matchDates.length - 1] ?? null) : null,
      },
      {
        id: "legend",
        title: "Legend",
        description: "Win 100 matches.",
        category: "special",
        featured: false,
        accent: "purple",
        target: 100,
        progress: Math.min(100, totalWins),
        xp: 750,
        unlockedAt: totalWins >= 100 ? (winDates[99] ?? null) : null,
      },
      {
        id: "unstoppable",
        title: "Unstoppable",
        description: "Achieve a 10-win streak.",
        category: "special",
        featured: false,
        accent: "ember",
        target: 10,
        progress: Math.min(10, Math.max(currentWinStreak, bestWinStreak)),
        xp: 1000,
        unlockedAt: bestWinStreak >= 10 ? (winDates[winDates.length - 1] ?? null) : null,
      },
      {
        id: "arena-explorer",
        title: "Arena Explorer",
        description: "Play 5 different RAGNAROK games.",
        category: "general",
        featured: false,
        accent: "purple",
        target: 5,
        progress: Math.min(5, distinctGames.size),
        xp: 150,
        unlockedAt: distinctGames.size >= 5 ? (matchDates[matchDates.length - 1] ?? null) : null,
      },
      {
        id: "squad-founder",
        title: "Squad Founder",
        description: "Join or create a community group.",
        category: "social",
        featured: false,
        accent: "blue",
        target: 1,
        progress: Math.min(1, groupCount),
        xp: 100,
        unlockedAt: groupCount >= 1 ? new Date().toISOString() : null,
      },
      {
        id: "carrom-ace",
        title: "Carrom Ace",
        description: "Win 3 Carrom matches.",
        category: "game_specific",
        featured: false,
        accent: "gold",
        target: 3,
        progress: Math.min(3, winsByGame.get("carrom") ?? 0),
        xp: 200,
        unlockedAt: (winsByGame.get("carrom") ?? 0) >= 3 ? (winDates[winDates.length - 1] ?? null) : null,
      },
      {
        id: "wordsmith",
        title: "Wordsmith",
        description: "Win 3 Word Chain matches.",
        category: "game_specific",
        featured: false,
        accent: "blue",
        target: 3,
        progress: Math.min(3, winsByGame.get("word-chain") ?? 0),
        xp: 200,
        unlockedAt: (winsByGame.get("word-chain") ?? 0) >= 3 ? (winDates[winDates.length - 1] ?? null) : null,
      },
      {
        id: "imposter-hunter",
        title: "Imposter Hunter",
        description: "Win 3 Imposter matches.",
        category: "game_specific",
        featured: false,
        accent: "ember",
        target: 3,
        progress: Math.min(3, winsByGame.get("imposter") ?? 0),
        xp: 200,
        unlockedAt: (winsByGame.get("imposter") ?? 0) >= 3 ? (winDates[winDates.length - 1] ?? null) : null,
      },
      {
        id: "trivia-whiz",
        title: "Trivia Whiz",
        description: "Win 3 Trivia Blitz matches.",
        category: "game_specific",
        featured: false,
        accent: "purple",
        target: 3,
        progress: Math.min(3, winsByGame.get("trivia-blitz") ?? 0),
        xp: 200,
        unlockedAt: (winsByGame.get("trivia-blitz") ?? 0) >= 3 ? (winDates[winDates.length - 1] ?? null) : null,
      },
    ].map((a) => ({
      ...a,
      unlocked: a.progress >= a.target,
    }));

    const unlockedItems = catalog.filter((a) => a.unlocked);
    const totalXp =
      unlockedItems.reduce((sum, a) => sum + a.xp, 0) + totalMatches * 25 + totalWins * 50;
    const xpPerLevel = 500;
    const level = Math.floor(totalXp / xpPerLevel) + 1;
    const currentXp = totalXp % xpPerLevel;
    const nextLevelXp = xpPerLevel;

    const recentlyUnlocked = unlockedItems
      .filter((a) => Boolean(a.unlockedAt))
      .sort((a, b) => Date.parse(b.unlockedAt!) - Date.parse(a.unlockedAt!))
      .slice(0, 6);

    res.json({
      ok: true,
      level,
      currentXp,
      nextLevelXp,
      unlockedCount: unlockedItems.length,
      totalCount: catalog.length,
      achievements: catalog,
      recentlyUnlocked,
    });
  });

  return router;
}
