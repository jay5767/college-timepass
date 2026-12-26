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

  return router;
}
