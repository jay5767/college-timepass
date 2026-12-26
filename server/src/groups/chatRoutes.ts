import express, { type Request, type Response, type Router } from "express";
import { z } from "zod";
import type { AuthConfig } from "../auth/config.js";
import { requireCsrf, resolveUserFromRequest } from "../auth/routes.js";
import type { IDataStore, UserRecord } from "../db/types.js";

const messageBodySchema = z
  .object({
    content: z.string().trim().min(1, "Message cannot be empty.").max(2000, "Message max 2000 characters."),
    replyToId: z.string().min(1).max(100).optional().nullable(),
  })
  .strict();

const editBodySchema = z
  .object({
    content: z.string().trim().min(1, "Message cannot be empty.").max(2000, "Message max 2000 characters."),
  })
  .strict();

const reactionBodySchema = z
  .object({
    emoji: z.string().trim().min(1).max(16),
  })
  .strict();

export function createGroupChatRouter(opts: {
  store: IDataStore;
  getConfig: () => AuthConfig;
  emitGroupChatEvent?: (groupId: string, event: string, payload: unknown) => void;
}): Router {
  const { store, getConfig, emitGroupChatEvent } = opts;
  const router = express.Router();

  async function requireMember(req: Request, res: Response): Promise<{ user: UserRecord; groupId: string; isOwner: boolean } | null> {
    const user = await resolveUserFromRequest(req, store, getConfig());
    if (!user) {
      res.status(401).json({ ok: false, error: "Sign in required to use Group Chat." });
      return null;
    }
    const groupId = String(req.params.id ?? "");
    const group = await store.getGroupById(groupId);
    if (!group) {
      res.status(404).json({ ok: false, error: "Group not found." });
      return null;
    }
    const isMember = await store.isGroupMember(groupId, user.id);
    if (!isMember) {
      res.status(403).json({ ok: false, error: "Only group members can access this chat." });
      return null;
    }
    return { user, groupId, isOwner: group.ownerId === user.id };
  }

  router.get("/api/groups/:id/messages", async (req, res) => {
    const ctx = await requireMember(req, res);
    if (!ctx) return;

    const limitRaw = Number(req.query.limit ?? 40);
    const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(Math.floor(limitRaw), 1), 100) : 40;
    const before = typeof req.query.before === "string" && req.query.before.trim() ? req.query.before.trim() : undefined;

    const data = await store.listGroupMessages({
      groupId: ctx.groupId,
      viewerId: ctx.user.id,
      limit,
      before,
    });
    res.json(data);
  });

  router.post("/api/groups/:id/messages", requireCsrf, async (req, res) => {
    const ctx = await requireMember(req, res);
    if (!ctx) return;

    const lim = await store.checkAndIncrementRateLimit(`gchat:send:${ctx.user.id}`, 30, 30_000);
    if (!lim.allowed) {
      res.status(429).json({ ok: false, error: "You are sending messages too fast. Slow down a moment." });
      return;
    }

    const parsed = messageBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: parsed.error.issues[0]?.message || "Invalid message." });
      return;
    }

    const replyToId = parsed.data.replyToId ?? null;
    if (replyToId) {
      const target = await store.getGroupMessageById(replyToId, ctx.user.id);
      if (!target || target.groupId !== ctx.groupId) {
        res.status(400).json({ ok: false, error: "Invalid reply target." });
        return;
      }
    }

    const message = await store.createGroupMessage({
      groupId: ctx.groupId,
      senderId: ctx.user.id,
      content: parsed.data.content,
      replyToId,
    });

    emitGroupChatEvent?.(ctx.groupId, "group_chat:message", message);
    res.status(201).json({ ok: true, message });
  });

  router.patch("/api/groups/:id/messages/:messageId", requireCsrf, async (req, res) => {
    const ctx = await requireMember(req, res);
    if (!ctx) return;

    const existing = await store.getGroupMessageById(String(req.params.messageId ?? ""), ctx.user.id);
    if (!existing || existing.groupId !== ctx.groupId) {
      res.status(404).json({ ok: false, error: "Message not found." });
      return;
    }
    if (existing.senderId !== ctx.user.id) {
      res.status(403).json({ ok: false, error: "You can only edit your own messages." });
      return;
    }

    const parsed = editBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: parsed.error.issues[0]?.message || "Invalid message." });
      return;
    }

    const updated = await store.editGroupMessage(existing.id, ctx.user.id, parsed.data.content);
    if (!updated) {
      res.status(404).json({ ok: false, error: "Message not found." });
      return;
    }

    emitGroupChatEvent?.(ctx.groupId, "group_chat:updated", updated);
    res.json({ ok: true, message: updated });
  });

  router.delete("/api/groups/:id/messages/:messageId", requireCsrf, async (req, res) => {
    const ctx = await requireMember(req, res);
    if (!ctx) return;

    const existing = await store.getGroupMessageById(String(req.params.messageId ?? ""), ctx.user.id);
    if (!existing || existing.groupId !== ctx.groupId) {
      res.status(404).json({ ok: false, error: "Message not found." });
      return;
    }
    if (existing.senderId !== ctx.user.id && !ctx.isOwner) {
      res.status(403).json({ ok: false, error: "You can only delete your own messages." });
      return;
    }

    const ok = await store.deleteGroupMessage(existing.id, ctx.user.id, ctx.isOwner);
    if (!ok) {
      res.status(404).json({ ok: false, error: "Message not found." });
      return;
    }

    emitGroupChatEvent?.(ctx.groupId, "group_chat:deleted", {
      groupId: ctx.groupId,
      messageId: existing.id,
    });
    res.json({ ok: true });
  });

  router.post("/api/groups/:id/messages/:messageId/reactions", requireCsrf, async (req, res) => {
    const ctx = await requireMember(req, res);
    if (!ctx) return;

    const existing = await store.getGroupMessageById(String(req.params.messageId ?? ""), ctx.user.id);
    if (!existing || existing.groupId !== ctx.groupId) {
      res.status(404).json({ ok: false, error: "Message not found." });
      return;
    }

    const parsed = reactionBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: "Invalid emoji reaction." });
      return;
    }

    const reactions = await store.toggleGroupMessageReaction(existing.id, ctx.user.id, parsed.data.emoji);
    if (!reactions) {
      res.status(404).json({ ok: false, error: "Message not found." });
      return;
    }

    emitGroupChatEvent?.(ctx.groupId, "group_chat:reaction", {
      groupId: ctx.groupId,
      messageId: existing.id,
      actorUserId: ctx.user.id,
      reactions: reactions.map((r) => ({ emoji: r.emoji, count: r.count })),
    });
    res.json({ ok: true, reactions });
  });

  return router;
}
