import express, { type NextFunction, type Request, type Response, type Router } from "express";
import { z } from "zod";
import type { AuthConfig } from "../auth/config.js";
import { getClientIp, maskIp } from "../auth/crypto.js";
import { requireCsrf, verifyAdminFromRequest } from "../auth/routes.js";
import type { IDataStore } from "../db/types.js";
import type { IRoomStore } from "../store/IRoomStore.js";

const fbStatusSchema = z.object({ status: z.enum(["new", "read", "resolved"]) }).strict();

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
}): Router {
  const router = express.Router();
  const { store, roomStore, getConfig } = deps;

  async function requireAdmin(req: Request, res: Response, next: NextFunction) {
    const cfg = getConfig();
    const admin = verifyAdminFromRequest(req, cfg);
    if (!admin) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    const lim = await store.checkAndIncrementRateLimit(`admin:api:${admin.sid}`, 60, 60_000);
    if (!lim.allowed) {
      res.status(429).json({ error: "Too many admin requests" });
      return;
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

  router.get("/api/admin/dashboard", async (_req, res) => {
    const stats = await store.getDashboardStats();
    const activeRooms = roomStore.all().length;
    res.json({ ...stats, activeRooms });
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
      };
    });
    res.json({ rooms });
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
