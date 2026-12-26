import express, { type NextFunction, type Request, type Response, type Router } from "express";
import { z } from "zod";
import type { AuthConfig } from "../auth/config.js";
import { getClientIp, maskIp } from "../auth/crypto.js";
import { requireCsrf, verifyAdminFromRequest } from "../auth/routes.js";
import type { IDataStore } from "../db/types.js";
import type { IRoomStore } from "../store/IRoomStore.js";
import { emitAdminUpdate, onAdminUpdate } from "./events.js";

const fbStatusSchema = z.object({ status: z.enum(["new", "read", "resolved"]) }).strict();
const banGuestSchema = z.object({ banned: z.boolean(), reason: z.string().max(200).optional() }).strict();

function csvEscape(v: unknown): string {
  const s = String(v ?? "").replace(/"/g, '""');
  return `"${s}"`;
}

function toCsv(headers: string[], rows: Array<Array<unknown>>): string {
  return [headers.map(csvEscape).join(","), ...rows.map((r) => r.map(csvEscape).join(","))].join("\n");
}

export function createAdminRouter(deps: {
  store: IDataStore;
  roomStore: IRoomStore;
  getConfig: () => AuthConfig;
  moderation?: {
    kickGuestByIpHash: (ipHash: string, reason: string) => number;
    abandonRoom: (code: string) => boolean;
    kickPlayerFromRoom: (code: string, playerId: string) => boolean;
    modifyRoom?: (
      code: string,
      patch: {
        gameId?: string;
        hostPlayerId?: string;
        statusAction?: "back_to_lobby";
        settings?: Record<string, unknown>;
      }
    ) => boolean;
    getGuestOnlineRooms: () => Map<string, string>;
  };
}): Router {
  const router = express.Router();
  const { store, roomStore, getConfig, moderation } = deps;

  async function requireAdmin(req: Request, res: Response, next: NextFunction) {
    const cfg = getConfig();
    const admin = verifyAdminFromRequest(req, cfg);
    if (!admin) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    if (req.path !== "/stream") {
      const lim = await store.checkAndIncrementRateLimit(`admin:api:${admin.sid}`, 240, 60_000);
      if (!lim.allowed) {
        res.status(429).json({ error: "Too many admin requests" });
        return;
      }
    }
    res.setHeader("X-Robots-Tag", "noindex, nofollow");
    next();
  }

  router.use("/api/admin", (req, res, next) => {
    // Allow /api/admin/login and /api/admin/logout without admin cookie
    if (req.path === "/login" || req.path === "/logout") {
      next();
      return;
    }
    void requireAdmin(req, res, next);
  });

  router.get("/api/admin/check", (_req, res) => {
    res.json({ ok: true });
  });

  router.get("/api/admin/stream", (req, res) => {
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders?.();
    res.write(`data: ${JSON.stringify({ type: "connected" })}\n\n`);

    let timer: NodeJS.Timeout | null = null;
    const unsub = onAdminUpdate((scope) => {
      if (timer) return;
      timer = setTimeout(() => {
        timer = null;
        res.write(`data: ${JSON.stringify({ type: "update", scope })}\n\n`);
      }, 200);
    });

    const ping = setInterval(() => {
      res.write(": ping\n\n");
    }, 25_000);

    req.on("close", () => {
      unsub();
      clearInterval(ping);
      if (timer) clearTimeout(timer);
    });
  });

  router.get("/api/admin/dashboard", async (_req, res) => {
    const stats = await store.getDashboardStats();
    const activeRooms = roomStore.all().length;
    const storageMode = process.env.DATABASE_URL?.trim() ? "postgres" : "memory";
    res.json({ ...stats, activeRooms, storageMode });
  });

  router.get("/api/admin/joins", async (_req, res) => {
    const joins = await store.listRecentJoinEvents(200);
    res.json({ joins });
  });

  router.get("/api/admin/rooms", (_req, res) => {
    const rooms = roomStore.all().map((r) => {
      const host = r.players.find((p) => p.isHost);
      return {
        code: r.code,
        gameType: r.selectedGameId,
        hostName: host?.nickname ?? "Unknown",
        playerCount: r.players.length,
        status: r.status,
        createdAt: new Date(r.lastActivityAt).toISOString(),
        players: r.players.map((p) => ({
          id: p.id,
          nickname: p.nickname,
          isHost: p.isHost,
          connected: p.connected,
        })),
      };
    });
    res.json({ rooms });
  });

  router.post("/api/admin/rooms/:code/abandon", requireCsrf, async (req, res) => {
    const ipMasked = maskIp(getClientIp(req));
    const code = req.params.code.toUpperCase();
    const ok = moderation?.abandonRoom(code) ?? Boolean(roomStore.get(code) && (roomStore.delete(code), true));
    if (!ok) {
      res.status(404).json({ error: "Room not found" });
      return;
    }
    await store.recordAdminAudit("abandon_room", `room:${code}`, ipMasked);
    emitAdminUpdate("rooms");
    res.json({ ok: true });
  });

  router.post("/api/admin/rooms/:code/kick/:playerId", requireCsrf, async (req, res) => {
    const ipMasked = maskIp(getClientIp(req));
    const code = req.params.code.toUpperCase();
    const ok = moderation?.kickPlayerFromRoom(code, req.params.playerId) ?? false;
    if (!ok) {
      res.status(404).json({ error: "Player or room not found" });
      return;
    }
    await store.recordAdminAudit("kick_player", `room:${code}:player:${req.params.playerId}`, ipMasked);
    emitAdminUpdate("rooms");
    res.json({ ok: true });
  });

  router.patch("/api/admin/rooms/:code", requireCsrf, async (req, res) => {
    const ipMasked = maskIp(getClientIp(req));
    const code = req.params.code.toUpperCase();
    const schema = z.object({
      gameId: z.string().max(64).optional(),
      hostPlayerId: z.string().max(80).optional(),
      statusAction: z.enum(["back_to_lobby"]).optional(),
      settings: z.record(z.unknown()).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid room update payload" });
      return;
    }
    const ok = moderation?.modifyRoom?.(code, parsed.data) ?? false;
    if (!ok) {
      res.status(404).json({ error: "Room not found or invalid game" });
      return;
    }
    await store.recordAdminAudit("modify_room", `room:${code}:${JSON.stringify(parsed.data).slice(0, 80)}`, ipMasked);
    emitAdminUpdate("rooms");
    res.json({ ok: true });
  });

  router.get("/api/admin/guests", async (req, res) => {
    const q = typeof req.query.q === "string" ? req.query.q : undefined;
    const guests = await store.listGuests(q);
    const onlineRooms = moderation?.getGuestOnlineRooms() ?? new Map<string, string>();
    res.json({
      guests: guests.map((g) => ({
        ...g,
        onlineRoomCode: onlineRooms.get(g.id) ?? null,
      })),
    });
  });

  router.post("/api/admin/guests/:id/ban", requireCsrf, async (req, res) => {
    const ipMasked = maskIp(getClientIp(req));
    const parsed = banGuestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid ban payload" });
      return;
    }
    const updated = await store.setGuestBan(req.params.id, parsed.data.banned, parsed.data.reason ?? "Banned by admin");
    if (!updated) {
      res.status(404).json({ error: "Guest not found" });
      return;
    }
    if (parsed.data.banned) {
      moderation?.kickGuestByIpHash(updated.id, "You have been banned by an admin.");
    }
    await store.recordAdminAudit(parsed.data.banned ? "ban_guest" : "unban_guest", `guest:${updated.id}`, ipMasked);
    emitAdminUpdate("guests");
    res.json({ ok: true, guest: updated });
  });

  router.post("/api/admin/guests/:id/kick", requireCsrf, async (req, res) => {
    const ipMasked = maskIp(getClientIp(req));
    const guest = await store.getGuestById(req.params.id);
    if (!guest) {
      res.status(404).json({ error: "Guest not found" });
      return;
    }
    const kickedCount = moderation?.kickGuestByIpHash(guest.id, "You were removed from the room by an admin.") ?? 0;
    await store.recordAdminAudit("kick_guest", `guest:${guest.id}`, ipMasked);
    emitAdminUpdate("all");
    res.json({ ok: true, kickedCount });
  });

  router.delete("/api/admin/guests/:id", requireCsrf, async (req, res) => {
    const ipMasked = maskIp(getClientIp(req));
    const ok = await store.deleteGuest(req.params.id);
    if (!ok) {
      res.status(404).json({ error: "Guest not found" });
      return;
    }
    await store.recordAdminAudit("delete_guest", `guest:${req.params.id}`, ipMasked);
    emitAdminUpdate("guests");
    res.json({ ok: true });
  });

  router.get("/api/admin/users", async (req, res) => {
    const q = typeof req.query.q === "string" ? req.query.q : undefined;
    const users = await store.listUsers(q);
    res.json({
      users: users.map((u) => ({
        id: u.id,
        displayName: u.displayName,
        avatarKey: u.avatarKey,
        hasEmail: Boolean(u.email),
        linkedMethods: [
          u.email ? "email" : null,
          u.googleSub ? "google" : null,
          u.githubId ? "github" : null,
        ].filter(Boolean),
        isDisabled: u.isDisabled,
        createdAt: u.createdAt,
        lastSeenAt: u.lastSeenAt,
        matchesPlayed: u.matchesPlayed,
      })),
    });
  });

  router.post("/api/admin/users/:id/reveal-email", requireCsrf, async (req, res) => {
    const ipMasked = maskIp(getClientIp(req));
    const user = await store.getUserById(req.params.id);
    if (!user) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    await store.recordAdminAudit("reveal_user_email", `user:${user.id}`, ipMasked);
    res.json({ email: user.email });
  });

  router.post("/api/admin/users/:id/disable", requireCsrf, async (req, res) => {
    const ipMasked = maskIp(getClientIp(req));
    const user = await store.getUserById(req.params.id);
    if (!user) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    const nextDisabled = !user.isDisabled;
    await store.updateUser(user.id, { isDisabled: nextDisabled });
    if (nextDisabled) await store.deleteAllUserSessions(user.id);
    await store.recordAdminAudit(nextDisabled ? "disable_user" : "enable_user", `user:${user.id}`, ipMasked);
    res.json({ ok: true, isDisabled: nextDisabled });
  });

  router.delete("/api/admin/users/:id", requireCsrf, async (req, res) => {
    const ipMasked = maskIp(getClientIp(req));
    const user = await store.getUserById(req.params.id);
    if (!user) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    await store.deleteUserAccount(user.id);
    await store.recordAdminAudit("delete_user", `user:${user.id}`, ipMasked);
    res.json({ ok: true });
  });

  router.get("/api/admin/matches", async (_req, res) => {
    const matches = await store.listMatches();
    res.json({ matches });
  });

  router.get("/api/admin/leaderboard", async (req, res) => {
    const gameType = typeof req.query.game === "string" ? req.query.game : "all";
    const period = (["daily", "weekly", "monthly", "all"].includes(String(req.query.period))
      ? String(req.query.period)
      : "all") as "daily" | "weekly" | "monthly" | "all";
    const result = await store.getLeaderboard({ gameType, period, page: 1, limit: 50 });
    res.json({ ok: true, ...result });
  });

  router.patch("/api/admin/matches/:matchId/players/:playerId", requireCsrf, async (req, res) => {
    const ipMasked = maskIp(getClientIp(req));
    const schema = z.object({
      score: z.coerce.number().int().min(-999999).max(999999).optional(),
      placement: z.coerce.number().int().min(1).max(64).optional(),
      result: z.enum(["win", "loss", "tie"]).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid match player update" });
      return;
    }
    const ok = await store.adminUpdateMatchPlayer(req.params.matchId, req.params.playerId, parsed.data);
    if (!ok) {
      res.status(404).json({ error: "Match or player entry not found" });
      return;
    }
    await store.recordAdminAudit(
      "edit_match_player",
      `match:${req.params.matchId}:player:${req.params.playerId}`,
      ipMasked
    );
    emitAdminUpdate("all");
    res.json({ ok: true });
  });

  router.delete("/api/admin/matches/:matchId", requireCsrf, async (req, res) => {
    const ipMasked = maskIp(getClientIp(req));
    const ok = await store.adminDeleteMatch(req.params.matchId);
    if (!ok) {
      res.status(404).json({ error: "Match not found" });
      return;
    }
    await store.recordAdminAudit("delete_match", `match:${req.params.matchId}`, ipMasked);
    emitAdminUpdate("all");
    res.json({ ok: true });
  });

  router.patch("/api/admin/users/:id", requireCsrf, async (req, res) => {
    const ipMasked = maskIp(getClientIp(req));
    const schema = z.object({
      displayName: z.string().trim().min(1).max(32).optional(),
      avatarKey: z.string().trim().min(1).max(64).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid user update" });
      return;
    }
    const updated = await store.updateUser(req.params.id, parsed.data);
    if (!updated) {
      res.status(404).json({ error: "User not found" });
      return;
    }
    await store.recordAdminAudit("edit_user", `user:${req.params.id}`, ipMasked);
    emitAdminUpdate("all");
    res.json({ ok: true, user: updated });
  });

  router.delete("/api/admin/users/:id/stats", requireCsrf, async (req, res) => {
    const ipMasked = maskIp(getClientIp(req));
    const user = await store.getUserById(req.params.id);
    if (!user) {
      res.status(404).json({ error: "User not found" });
      return;
    }
    await store.adminResetUserStats(user.id);
    await store.recordAdminAudit("reset_user_stats", `user:${user.id}`, ipMasked);
    emitAdminUpdate("all");
    res.json({ ok: true });
  });

  router.get("/api/admin/servers", async (_req, res) => {
    const servers = await store.adminListAllServers();
    res.json({ servers });
  });

  router.delete("/api/admin/servers/:serverId", requireCsrf, async (req, res) => {
    const ipMasked = maskIp(getClientIp(req));
    const ok = await store.deleteGameServer(req.params.serverId);
    if (!ok) {
      res.status(404).json({ error: "Server not found" });
      return;
    }
    await store.recordAdminAudit("delete_server", `server:${req.params.serverId}`, ipMasked);
    res.json({ ok: true });
  });

  router.get("/api/admin/voice", async (_req, res) => {
    const channels = await store.adminListAllVoiceChannels();
    res.json({ channels });
  });

  router.delete("/api/admin/voice/:channelId", requireCsrf, async (req, res) => {
    const ipMasked = maskIp(getClientIp(req));
    const ok = await store.deleteVoiceChannel(req.params.channelId);
    if (!ok) {
      res.status(404).json({ error: "Voice channel not found" });
      return;
    }
    await store.recordAdminAudit("delete_voice_channel", `voice:${req.params.channelId}`, ipMasked);
    res.json({ ok: true });
  });

  router.get("/api/admin/login-logs", async (req, res) => {
    const method = typeof req.query.method === "string" && req.query.method ? req.query.method : undefined;
    const result = typeof req.query.result === "string" && req.query.result ? req.query.result : undefined;
    const date = typeof req.query.date === "string" && req.query.date ? req.query.date : undefined;
    const logs = await store.listLoginEvents({ method, result, date });
    res.json({ logs });
  });

  router.get("/api/admin/feedback", async (req, res) => {
    const status = typeof req.query.status === "string" && req.query.status ? req.query.status : undefined;
    const category = typeof req.query.category === "string" && req.query.category ? req.query.category : undefined;
    const items = await store.listFeedback({ status, category });
    res.json({
      feedback: items.map((f) => ({
        id: f.id,
        displayName: f.displayName,
        category: f.category,
        message: f.message,
        hasContactEmail: Boolean(f.contactEmail),
        status: f.status,
        createdAt: f.createdAt,
        ipMasked: f.ipMasked,
      })),
    });
  });

  router.post("/api/admin/feedback/:id/reveal-email", requireCsrf, async (req, res) => {
    const ipMasked = maskIp(getClientIp(req));
    const fb = await store.getFeedbackById(req.params.id);
    if (!fb) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    await store.recordAdminAudit("reveal_feedback_email", `feedback:${fb.id}`, ipMasked);
    res.json({ contactEmail: fb.contactEmail });
  });

  router.patch("/api/admin/feedback/:id", requireCsrf, async (req, res) => {
    const ipMasked = maskIp(getClientIp(req));
    const parsed = fbStatusSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Invalid status" });
      return;
    }
    const updated = await store.updateFeedbackStatus(req.params.id, parsed.data.status);
    if (!updated) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    await store.recordAdminAudit(`feedback_status_${parsed.data.status}`, `feedback:${updated.id}`, ipMasked);
    res.json({ ok: true, status: updated.status });
  });

  router.delete("/api/admin/feedback/:id", requireCsrf, async (req, res) => {
    const ipMasked = maskIp(getClientIp(req));
    const ok = await store.deleteFeedback(req.params.id);
    if (!ok) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    await store.recordAdminAudit("delete_feedback", `feedback:${req.params.id}`, ipMasked);
    res.json({ ok: true });
  });

  router.get("/api/admin/audit", async (_req, res) => {
    const audit = await store.listAdminAudit();
    res.json({ audit });
  });

  router.get("/api/admin/downloads", async (req, res) => {
    const platform =
      typeof req.query.platform === "string" && req.query.platform
        ? req.query.platform
        : undefined;
    const downloads = await store.listAppDownloads({ platform });
    res.json({ downloads });
  });

  router.get("/api/admin/export/:type", async (req, res) => {
    const ipMasked = maskIp(getClientIp(req));
    const type = req.params.type;
    const includeEmails = req.query.includeEmails === "true";

    await store.recordAdminAudit(
      includeEmails ? `export_${type}_with_emails` : `export_${type}`,
      type,
      ipMasked
    );

    let csv = "";
    if (type === "users") {
      const users = await store.listUsers();
      const headers = includeEmails
        ? ["id", "displayName", "email", "createdAt", "lastSeenAt", "matchesPlayed", "isDisabled"]
        : ["id", "displayName", "createdAt", "lastSeenAt", "matchesPlayed", "isDisabled"];
      csv = toCsv(
        headers,
        users.map((u) =>
          includeEmails
            ? [u.id, u.displayName, u.email ?? "", u.createdAt, u.lastSeenAt, u.matchesPlayed, u.isDisabled]
            : [u.id, u.displayName, u.createdAt, u.lastSeenAt, u.matchesPlayed, u.isDisabled]
        )
      );
    } else if (type === "matches") {
      const matches = await store.listMatches();
      csv = toCsv(
        ["id", "gameType", "startedAt", "endedAt", "players"],
        matches.map((m) => [
          m.id,
          m.gameType,
          m.startedAt,
          m.endedAt,
          m.players.map((p) => `${p.guestName}:${p.score}`).join(" | "),
        ])
      );
    } else if (type === "joins") {
      const joins = await store.listRecentJoinEvents(500);
      csv = toCsv(
        ["id", "guestName", "userId", "roomCode", "gameType", "ipMasked", "joinedAt"],
        joins.map((j) => [j.id, j.guestName, j.userId ?? "", j.roomCode, j.gameType, j.ipMasked, j.joinedAt])
      );
    } else if (type === "feedback") {
      const fb = await store.listFeedback();
      const headers = includeEmails
        ? ["id", "category", "displayName", "contactEmail", "message", "status", "createdAt"]
        : ["id", "category", "displayName", "message", "status", "createdAt"];
      csv = toCsv(
        headers,
        fb.map((f) =>
          includeEmails
            ? [f.id, f.category, f.displayName, f.contactEmail ?? "", f.message, f.status, f.createdAt]
            : [f.id, f.category, f.displayName, f.message, f.status, f.createdAt]
        )
      );
    } else if (type === "login-logs") {
      const logs = await store.listLoginEvents();
      csv = toCsv(
        ["id", "method", "result", "emailHash", "ipMasked", "reason", "createdAt"],
        logs.map((l) => [l.id, l.method, l.result, l.emailHash, l.ipMasked, l.reason, l.createdAt])
      );
    } else if (type === "guests") {
      const guests = await store.listGuests();
      csv = toCsv(
        ["id", "guestName", "ipMasked", "matchesPlayed", "wins", "losses", "bestScore", "lastGame", "isBanned", "firstSeenAt", "lastSeenAt"],
        guests.map((g) => [
          g.id,
          g.guestName,
          g.ipMasked,
          g.matchesPlayed,
          g.wins,
          g.losses,
          g.bestScore,
          g.lastGame,
          g.isBanned,
          g.firstSeenAt,
          g.lastSeenAt,
        ])
      );
    } else if (type === "downloads") {
      const downloads = await store.listAppDownloads();
      csv = toCsv(
        ["id", "displayName", "userId", "platform", "deviceInfo", "ipMasked", "createdAt"],
        downloads.map((d) => [
          d.id,
          d.displayName,
          d.userId ?? "",
          d.platform,
          d.deviceInfo,
          d.ipMasked,
          d.createdAt,
        ])
      );
    } else {
      res.status(404).json({ error: "Not found" });
      return;
    }

    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="ragnarok-${type}.csv"`);
    res.send(csv);
  });

  return router;
}
