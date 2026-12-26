import express, { type Request, type Response, type Router } from "express";
import { z } from "zod";
import type { AuthConfig } from "../auth/config.js";
import { requireCsrf, resolveUserFromRequest } from "../auth/routes.js";
import type { DmConversationRecord, IDataStore, UserRecord } from "../db/types.js";
import type { NotifyUserFn } from "../notifications/routes.js";

const SAFE_IMAGE_DATA_URL_RE = /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/;
const MAX_IMAGE_DATA_LEN = 1_500_000;

const startConvSchema = z
  .object({
    targetUserId: z.string().trim().min(1).max(128),
  })
  .strict();

const createMessageSchema = z
  .object({
    content: z.string().trim().max(2000, "Message max 2000 characters.").optional().default(""),
    imageData: z
      .string()
      .max(MAX_IMAGE_DATA_LEN, "Image attachment is too large (max ~1 MB).")
      .refine((v) => SAFE_IMAGE_DATA_URL_RE.test(v), "Only PNG, JPEG, WEBP, or GIF image attachments are supported.")
      .nullable()
      .optional(),
    replyToId: z.string().trim().max(128).nullable().optional(),
  })
  .strict()
  .refine((d) => d.content.length > 0 || Boolean(d.imageData), {
    message: "Message text or image attachment is required.",
  });

const editMessageSchema = z
  .object({
    content: z.string().trim().min(1, "Message cannot be empty.").max(2000, "Message max 2000 characters."),
  })
  .strict();

const reactionSchema = z
  .object({
    emoji: z.string().trim().min(1).max(16),
  })
  .strict();

const reportSchema = z
  .object({
    reportedUserId: z.string().trim().min(1).max(128),
    conversationId: z.string().trim().max(128).nullable().optional(),
    messageId: z.string().trim().max(128).nullable().optional(),
    reason: z.string().trim().min(3, "Please provide a brief reason.").max(500),
  })
  .strict();

export function createDmRouter(opts: {
  store: IDataStore;
  getConfig: () => AuthConfig;
  isUserOnline?: (userId: string) => boolean;
  emitToConversation?: (conversationId: string, event: string, payload: unknown) => void;
  emitToUser?: (userId: string, event: string, payload: unknown) => void;
  notifyUser?: NotifyUserFn;
}): Router {
  const { store, getConfig, isUserOnline, emitToConversation, emitToUser, notifyUser } = opts;
  const router = express.Router();

  const checkOnline = (userId: string, lastSeenAt: string): boolean => {
    if (isUserOnline?.(userId)) return true;
    const ts = Date.parse(lastSeenAt);
    return Number.isFinite(ts) && Date.now() - ts < 90_000;
  };

  async function requireUser(req: Request, res: Response): Promise<UserRecord | null> {
    const user = await resolveUserFromRequest(req, store, getConfig());
    if (!user) {
      res.status(401).json({ ok: false, error: "Sign in required to use Direct Messages." });
      return null;
    }
    return user;
  }

  function getPeerId(c: DmConversationRecord, userId: string): string | null {
    if (c.userAId === userId) return c.userBId;
    if (c.userBId === userId) return c.userAId;
    return null;
  }

  router.get("/api/dm/unread-count", async (req, res) => {
    const user = await resolveUserFromRequest(req, store, getConfig());
    if (!user) return res.json({ ok: true, unreadCount: 0 });
    const unreadCount = await store.countTotalDmUnread(user.id);
    return res.json({ ok: true, unreadCount });
  });

  router.get("/api/dm/conversations", async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    const list = await store.listDmConversationsForUser(user.id);
    const conversations = list.map((c) => ({
      ...c,
      peerOnline: checkOnline(c.peerUserId, c.peerLastSeenAt),
    }));
    return res.json({ ok: true, conversations });
  });

  router.post("/api/dm/conversations", requireCsrf, async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    const parsed = startConvSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ ok: false, error: "Invalid recipient." });
    }
    const targetId = parsed.data.targetUserId;
    if (targetId === user.id) {
      return res.status(400).json({ ok: false, error: "You cannot message yourself." });
    }
    const target = await store.getUserById(targetId);
    if (!target || target.isDisabled) {
      return res.status(404).json({ ok: false, error: "Player not found." });
    }
    if (await store.isBlockedEitherWay(user.id, targetId)) {
      return res.status(403).json({ ok: false, error: "Direct messages are blocked between you and this player." });
    }
    if (!(await store.areFriends(user.id, targetId))) {
      return res.status(403).json({ ok: false, error: "You can only send Direct Messages to friends." });
    }
    const conv = await store.getOrCreateDmConversation(user.id, targetId);
    const all = await store.listDmConversationsForUser(user.id);
    const view = all.find((c) => c.id === conv.id);
    return res.json({
      ok: true,
      conversation: view
        ? { ...view, peerOnline: checkOnline(view.peerUserId, view.peerLastSeenAt) }
        : {
            id: conv.id,
            peerUserId: target.id,
            peerPlayerId: target.playerId,
            peerDisplayName: target.displayName,
            peerAvatarKey: target.avatarKey,
            peerLastSeenAt: target.lastSeenAt,
            peerOnline: checkOnline(target.id, target.lastSeenAt),
            lastMessagePreview: "No messages yet",
            lastMessageAt: conv.lastMessageAt,
            unreadCount: 0,
            peerLastReadAt: conv.createdAt,
            blockedByMe: false,
            blockedMe: false,
          },
    });
  });

  router.get("/api/dm/conversations/:id/messages", async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    const conv = await store.getDmConversationById(req.params.id);
    if (!conv || !getPeerId(conv, user.id)) {
      return res.status(403).json({ ok: false, error: "You do not have access to this conversation." });
    }
    const before = typeof req.query.before === "string" ? req.query.before : undefined;
    const limit = typeof req.query.limit === "string" ? Number(req.query.limit) : 50;
    const { messages, hasMore } = await store.listDmMessages({
      conversationId: conv.id,
      viewerId: user.id,
      limit: Number.isFinite(limit) ? limit : 50,
      before,
    });
    return res.json({ ok: true, messages, hasMore });
  });

  router.post("/api/dm/conversations/:id/messages", requireCsrf, async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    const rl = await store.checkAndIncrementRateLimit(`dm_send:${user.id}`, 30, 30_000);
    if (!rl.allowed) {
      return res.status(429).json({ ok: false, error: "You are sending messages too fast. Please slow down." });
    }

    const conv = await store.getDmConversationById(req.params.id);
    const peerId = conv ? getPeerId(conv, user.id) : null;
    if (!conv || !peerId) {
      return res.status(403).json({ ok: false, error: "You do not have access to this conversation." });
    }
    if (await store.isBlockedEitherWay(user.id, peerId)) {
      return res.status(403).json({ ok: false, error: "Messaging is unavailable because one of you has blocked the other." });
    }
    if (!(await store.areFriends(user.id, peerId))) {
      return res.status(403).json({ ok: false, error: "You must be friends to send messages." });
    }

    const parsed = createMessageSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ ok: false, error: parsed.error.issues[0]?.message ?? "Invalid message." });
    }

    if (parsed.data.replyToId) {
      const replyTarget = await store.getDmMessageById(parsed.data.replyToId, user.id);
      if (!replyTarget || replyTarget.conversationId !== conv.id) {
        return res.status(400).json({ ok: false, error: "Invalid reply target." });
      }
    }

    const message = await store.createDmMessage({
      conversationId: conv.id,
      senderId: user.id,
      content: parsed.data.content,
      imageData: parsed.data.imageData ?? null,
      replyToId: parsed.data.replyToId ?? null,
    });

    emitToConversation?.(conv.id, "dm:message", message);
    emitToUser?.(peerId, "dm:message", message);
    const peerUnread = await store.countTotalDmUnread(peerId);
    emitToUser?.(peerId, "dm:unread", { unreadCount: peerUnread, conversationId: conv.id });

    void notifyUser?.({
      userId: peerId,
      category: "messages",
      type: "direct_message",
      title: `New message from ${user.displayName}`,
      body: parsed.data.content ? parsed.data.content.slice(0, 90) : "📷 Sent an image attachment",
      link: `/messages/${encodeURIComponent(conv.id)}`,
      actorId: user.id,
      actorDisplayName: user.displayName,
      actorAvatarKey: user.avatarKey,
      dedupeKey: `dm_msg:${message.id}`,
    }).catch(() => {});

    return res.status(201).json({ ok: true, message });
  });

  router.post("/api/dm/conversations/:id/read", requireCsrf, async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    const conv = await store.getDmConversationById(req.params.id);
    const peerId = conv ? getPeerId(conv, user.id) : null;
    if (!conv || !peerId) {
      return res.status(403).json({ ok: false, error: "Access denied." });
    }
    const readAt = await store.markDmConversationRead(conv.id, user.id);
    const unreadCount = await store.countTotalDmUnread(user.id);
    emitToConversation?.(conv.id, "dm:read", { conversationId: conv.id, userId: user.id, readAt });
    emitToUser?.(peerId, "dm:read", { conversationId: conv.id, userId: user.id, readAt });
    emitToUser?.(user.id, "dm:unread", { unreadCount, conversationId: conv.id });
    return res.json({ ok: true, readAt, unreadCount });
  });

  router.patch("/api/dm/messages/:messageId", requireCsrf, async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    const existing = await store.getDmMessageById(req.params.messageId, user.id);
    if (!existing) return res.status(404).json({ ok: false, error: "Message not found." });
    if (existing.senderId !== user.id) {
      return res.status(403).json({ ok: false, error: "You can only edit your own messages." });
    }
    const parsed = editMessageSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ ok: false, error: parsed.error.issues[0]?.message ?? "Invalid message." });
    }
    const updated = await store.editDmMessage(existing.id, user.id, parsed.data.content);
    if (!updated) return res.status(404).json({ ok: false, error: "Message not found." });

    const conv = await store.getDmConversationById(existing.conversationId);
    const peerId = conv ? getPeerId(conv, user.id) : null;
    emitToConversation?.(existing.conversationId, "dm:edited", updated);
    if (peerId) emitToUser?.(peerId, "dm:edited", updated);
    return res.json({ ok: true, message: updated });
  });

  router.delete("/api/dm/messages/:messageId", requireCsrf, async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    const existing = await store.getDmMessageById(req.params.messageId, user.id);
    if (!existing) return res.status(404).json({ ok: false, error: "Message not found." });
    if (existing.senderId !== user.id) {
      return res.status(403).json({ ok: false, error: "You can only delete your own messages." });
    }
    const ok = await store.deleteDmMessage(existing.id, user.id);
    if (!ok) return res.status(404).json({ ok: false, error: "Message not found." });

    const conv = await store.getDmConversationById(existing.conversationId);
    const peerId = conv ? getPeerId(conv, user.id) : null;
    const payload = { id: existing.id, conversationId: existing.conversationId };
    emitToConversation?.(existing.conversationId, "dm:deleted", payload);
    if (peerId) emitToUser?.(peerId, "dm:deleted", payload);
    return res.json({ ok: true });
  });

  router.post("/api/dm/messages/:messageId/reactions", requireCsrf, async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    const existing = await store.getDmMessageById(req.params.messageId, user.id);
    if (!existing) return res.status(404).json({ ok: false, error: "Message not found." });
    const conv = await store.getDmConversationById(existing.conversationId);
    const peerId = conv ? getPeerId(conv, user.id) : null;
    if (!conv || !peerId) {
      return res.status(403).json({ ok: false, error: "Access denied." });
    }
    const parsed = reactionSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ ok: false, error: "Invalid reaction." });
    }
    const reactions = await store.toggleDmMessageReaction(existing.id, user.id, parsed.data.emoji);
    if (!reactions) return res.status(404).json({ ok: false, error: "Message not found." });

    const payload = {
      conversationId: existing.conversationId,
      messageId: existing.id,
      actorUserId: user.id,
      reactions: reactions.map(({ emoji, count }) => ({ emoji, count })),
    };
    emitToConversation?.(existing.conversationId, "dm:reaction", payload);
    emitToUser?.(peerId, "dm:reaction", payload);
    return res.json({ ok: true, reactions });
  });

  router.get("/api/dm/blocked", async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    const blocked = await store.listBlockedUsers(user.id);
    return res.json({ ok: true, blocked });
  });

  router.post("/api/dm/block/:userId", requireCsrf, async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    const targetId = req.params.userId;
    if (targetId === user.id) {
      return res.status(400).json({ ok: false, error: "You cannot block yourself." });
    }
    await store.blockUser(user.id, targetId);
    emitToUser?.(targetId, "dm:block_changed", { byUserId: user.id, blocked: true });
    return res.json({ ok: true });
  });

  router.delete("/api/dm/block/:userId", requireCsrf, async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    const targetId = req.params.userId;
    await store.unblockUser(user.id, targetId);
    emitToUser?.(targetId, "dm:block_changed", { byUserId: user.id, blocked: false });
    return res.json({ ok: true });
  });

  router.post("/api/dm/report", requireCsrf, async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    const rl = await store.checkAndIncrementRateLimit(`dm_report:${user.id}`, 10, 300_000);
    if (!rl.allowed) {
      return res.status(429).json({ ok: false, error: "Too many reports submitted. Please wait." });
    }
    const parsed = reportSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ ok: false, error: parsed.error.issues[0]?.message ?? "Invalid report." });
    }
    const report = await store.createDmReport({
      reporterId: user.id,
      reportedUserId: parsed.data.reportedUserId,
      conversationId: parsed.data.conversationId ?? null,
      messageId: parsed.data.messageId ?? null,
      reason: parsed.data.reason,
    });
    return res.status(201).json({ ok: true, report });
  });

  return router;
}
