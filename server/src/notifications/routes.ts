import express, { type Request, type Response, type Router } from "express";
import { z } from "zod";
import type { AuthConfig } from "../auth/config.js";
import { requireCsrf, resolveUserFromRequest } from "../auth/routes.js";
import type { IDataStore, NotificationCategory, NotificationRecord, UserRecord } from "../db/types.js";

export type NotifyUserFn = (input: {
  userId: string;
  category: NotificationCategory;
  type: string;
  title: string;
  body: string;
  link: string;
  actorId?: string | null;
  actorDisplayName?: string | null;
  actorAvatarKey?: string | null;
  dedupeKey?: string | null;
  essential?: boolean;
}) => Promise<NotificationRecord | null>;

export function createNotificationDispatcher(opts: {
  store: IDataStore;
  emitToUser?: (userId: string, event: string, payload: unknown) => void;
}): NotifyUserFn {
  const { store, emitToUser } = opts;

  return async (input) => {
    if (!input.essential) {
      const prefs = await store.getNotificationPreferences(input.userId);
      const allowed =
        (input.category === "messages" && prefs.directMessages) ||
        (input.category === "friends" && prefs.friendRequests) ||
        (input.category === "groups" && prefs.groups) ||
        (input.category === "servers" && prefs.servers) ||
        (input.category === "voice" && prefs.voiceInvites) ||
        (input.category === "system" && prefs.systemAnnouncements);
      if (!allowed) return null;
    }

    const notif = await store.createNotification({
      userId: input.userId,
      category: input.category,
      type: input.type,
      title: input.title,
      body: input.body,
      link: input.link,
      actorId: input.actorId ?? null,
      actorDisplayName: input.actorDisplayName ?? null,
      actorAvatarKey: input.actorAvatarKey ?? null,
      dedupeKey: input.dedupeKey ?? null,
    });
    if (!notif) return null;

    const unreadCount = await store.countUnreadNotifications(input.userId);
    emitToUser?.(input.userId, "notification:new", { notification: notif, unreadCount });
    emitToUser?.(input.userId, "notification:unread", { unreadCount });
    return notif;
  };
}

const updatePrefsSchema = z
  .object({
    directMessages: z.boolean().optional(),
    friendRequests: z.boolean().optional(),
    groups: z.boolean().optional(),
    servers: z.boolean().optional(),
    voiceInvites: z.boolean().optional(),
    systemAnnouncements: z.boolean().optional(),
  })
  .strict();

export function createNotificationsRouter(opts: {
  store: IDataStore;
  getConfig: () => AuthConfig;
  emitToUser?: (userId: string, event: string, payload: unknown) => void;
}): Router {
  const { store, getConfig, emitToUser } = opts;
  const router = express.Router();

  async function requireUser(req: Request, res: Response): Promise<UserRecord | null> {
    const user = await resolveUserFromRequest(req, store, getConfig());
    if (!user) {
      res.status(401).json({ ok: false, error: "Sign in required to view notifications." });
      return null;
    }
    return user;
  }

  router.get("/api/notifications/unread-count", async (req, res) => {
    const user = await resolveUserFromRequest(req, store, getConfig());
    if (!user) return res.json({ ok: true, unreadCount: 0 });
    const unreadCount = await store.countUnreadNotifications(user.id);
    return res.json({ ok: true, unreadCount });
  });

  router.get("/api/notifications", async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    const rawCat = typeof req.query.category === "string" ? req.query.category.trim() : "all";
    const validCats = new Set<NotificationCategory>(["friends", "messages", "groups", "servers", "voice", "system"]);
    const category = validCats.has(rawCat as NotificationCategory) ? (rawCat as NotificationCategory) : undefined;
    const before = typeof req.query.before === "string" ? req.query.before : undefined;
    const limit = typeof req.query.limit === "string" ? Number(req.query.limit) : 25;

    const [{ notifications, hasMore }, unreadCount] = await Promise.all([
      store.listNotifications({
        userId: user.id,
        category,
        limit: Number.isFinite(limit) ? limit : 25,
        before,
      }),
      store.countUnreadNotifications(user.id),
    ]);
    return res.json({ ok: true, notifications, hasMore, unreadCount });
  });

  router.post("/api/notifications/read-all", requireCsrf, async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    await store.markAllNotificationsRead(user.id);
    emitToUser?.(user.id, "notification:unread", { unreadCount: 0 });
    return res.json({ ok: true, unreadCount: 0 });
  });

  router.post("/api/notifications/:id/read", requireCsrf, async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    const ok = await store.markNotificationRead(req.params.id, user.id);
    if (!ok) return res.status(404).json({ ok: false, error: "Notification not found." });
    const unreadCount = await store.countUnreadNotifications(user.id);
    emitToUser?.(user.id, "notification:unread", { unreadCount });
    return res.json({ ok: true, unreadCount });
  });

  router.delete("/api/notifications/clear-read", requireCsrf, async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    const cleared = await store.clearReadNotifications(user.id);
    const unreadCount = await store.countUnreadNotifications(user.id);
    return res.json({ ok: true, cleared, unreadCount });
  });

  router.delete("/api/notifications/:id", requireCsrf, async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    const ok = await store.deleteNotification(req.params.id, user.id);
    if (!ok) return res.status(404).json({ ok: false, error: "Notification not found." });
    const unreadCount = await store.countUnreadNotifications(user.id);
    emitToUser?.(user.id, "notification:unread", { unreadCount });
    return res.json({ ok: true, unreadCount });
  });

  router.get("/api/notifications/preferences", async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    const preferences = await store.getNotificationPreferences(user.id);
    return res.json({ ok: true, preferences });
  });

  router.patch("/api/notifications/preferences", requireCsrf, async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    const parsed = updatePrefsSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ ok: false, error: "Invalid preferences payload." });
    }
    const preferences = await store.updateNotificationPreferences(user.id, parsed.data);
    return res.json({ ok: true, preferences });
  });

  return router;
}
