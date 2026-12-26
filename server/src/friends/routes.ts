import express, { type Request, type Response, type Router } from "express";
import { z } from "zod";
import type { AuthConfig } from "../auth/config.js";
import { requireCsrf, resolveUserFromRequest } from "../auth/routes.js";
import type { IDataStore, UserRecord } from "../db/types.js";

const requestBodySchema = z
  .object({
    targetUserId: z.string().min(1).max(100).optional(),
    username: z.string().trim().min(2).max(16).optional(),
  })
  .strict();

export function createFriendsRouter(opts: {
  store: IDataStore;
  getConfig: () => AuthConfig;
  isUserOnline?: (userId: string) => boolean;
}): Router {
  const { store, getConfig, isUserOnline } = opts;
  const router = express.Router();

  const checkOnline = (userId: string, lastSeenAt: string): boolean => {
    if (isUserOnline?.(userId)) return true;
    const ts = Date.parse(lastSeenAt);
    return Number.isFinite(ts) && Date.now() - ts < 90_000;
  };

  async function requireUser(req: Request, res: Response): Promise<UserRecord | null> {
    const user = await resolveUserFromRequest(req, store, getConfig());
    if (!user) {
      res.status(401).json({ ok: false, error: "Sign in required to use Friends." });
      return null;
    }
    return user;
  }

  router.get("/api/friends", async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    await store.updateUser(user.id, { lastSeenAt: new Date().toISOString() }).catch(() => {});

    const [friends, incoming, outgoing] = await Promise.all([
      store.listFriends(user.id),
      store.listIncomingFriendRequests(user.id),
      store.listOutgoingFriendRequests(user.id),
    ]);

    res.json({
      friends: friends.map((f) => ({
        userId: f.userId,
        displayName: f.displayName,
        avatarKey: f.avatarKey,
        online: checkOnline(f.userId, f.lastSeenAt),
        friendsSince: f.friendsSince,
      })),
      incoming: incoming.map((r) => ({
        id: r.id,
        userId: r.userId,
        displayName: r.displayName,
        avatarKey: r.avatarKey,
        online: checkOnline(r.userId, r.lastSeenAt),
        createdAt: r.createdAt,
      })),
      outgoing: outgoing.map((r) => ({
        id: r.id,
        userId: r.userId,
        displayName: r.displayName,
        avatarKey: r.avatarKey,
        online: checkOnline(r.userId, r.lastSeenAt),
        createdAt: r.createdAt,
      })),
    });
  });

  router.get("/api/friends/search", async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;

    const raw = typeof req.query.username === "string" ? req.query.username.trim() : "";
    if (raw.length < 2 || raw.length > 16 || !/^[a-zA-Z0-9 ]+$/.test(raw)) {
      res.status(400).json({ ok: false, error: "Enter an exact username (2–16 letters, numbers, or spaces)." });
      return;
    }

    const found = await store.findUserByExactUsername(raw);
    if (!found) {
      res.json({ results: [] });
      return;
    }
    if (found.id === user.id) {
      res.json({ results: [], selfMatch: true });
      return;
    }

    const alreadyFriends = await store.areFriends(user.id, found.id);
    let relationStatus: "none" | "friends" | "outgoing_pending" | "incoming_pending" = "none";
    let requestId: string | null = null;

    if (alreadyFriends) {
      relationStatus = "friends";
    } else {
      const pending = await store.getPendingFriendRequestBetween(user.id, found.id);
      if (pending) {
        requestId = pending.id;
        relationStatus = pending.senderId === user.id ? "outgoing_pending" : "incoming_pending";
      }
    }

    res.json({
      results: [
        {
          userId: found.id,
          displayName: found.displayName,
          avatarKey: found.avatarKey,
          online: checkOnline(found.id, found.lastSeenAt),
          relationStatus,
          requestId,
        },
      ],
    });
  });

  router.post("/api/friends/request", requireCsrf, async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;

    const parsed = requestBodySchema.safeParse(req.body);
    if (!parsed.success || (!parsed.data.targetUserId && !parsed.data.username)) {
      res.status(400).json({ ok: false, error: "Target username or user ID is required." });
      return;
    }

    const target = parsed.data.targetUserId
      ? await store.getUserById(parsed.data.targetUserId)
      : await store.findUserByExactUsername(parsed.data.username ?? "");

    if (!target || target.isDisabled) {
      res.status(404).json({ ok: false, error: "User not found." });
      return;
    }
    if (target.id === user.id) {
      res.status(400).json({ ok: false, error: "You cannot send a friend request to yourself." });
      return;
    }
    if (await store.areFriends(user.id, target.id)) {
      res.status(409).json({ ok: false, error: "You are already friends with this player." });
      return;
    }
    const existingPending = await store.getPendingFriendRequestBetween(user.id, target.id);
    if (existingPending) {
      res.status(409).json({
        ok: false,
        error:
          existingPending.senderId === user.id
            ? "Friend request already sent and pending."
            : "This player already sent you a friend request — check your Requests tab.",
      });
      return;
    }

    const created = await store.createFriendRequest(user.id, target.id);
    res.status(201).json({ ok: true, request: created });
  });

  router.post("/api/friends/requests/:id/accept", requireCsrf, async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;

    const existing = await store.getFriendRequestById(req.params.id);
    if (!existing) {
      res.status(404).json({ ok: false, error: "Friend request not found." });
      return;
    }
    if (existing.receiverId !== user.id) {
      res.status(403).json({ ok: false, error: "You do not have permission to accept this request." });
      return;
    }
    if (existing.status !== "pending") {
      res.status(409).json({ ok: false, error: "This friend request is no longer pending." });
      return;
    }

    const ok = await store.acceptFriendRequest(existing.id, user.id);
    if (!ok) {
      res.status(409).json({ ok: false, error: "Unable to accept friend request." });
      return;
    }
    res.json({ ok: true });
  });

  router.post("/api/friends/requests/:id/decline", requireCsrf, async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;

    const existing = await store.getFriendRequestById(req.params.id);
    if (!existing) {
      res.status(404).json({ ok: false, error: "Friend request not found." });
      return;
    }
    if (existing.receiverId !== user.id) {
      res.status(403).json({ ok: false, error: "You do not have permission to decline this request." });
      return;
    }
    if (existing.status !== "pending") {
      res.status(409).json({ ok: false, error: "This friend request is no longer pending." });
      return;
    }

    await store.declineFriendRequest(existing.id, user.id);
    res.json({ ok: true });
  });

  router.post("/api/friends/requests/:id/cancel", requireCsrf, async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;

    const existing = await store.getFriendRequestById(req.params.id);
    if (!existing) {
      res.status(404).json({ ok: false, error: "Friend request not found." });
      return;
    }
    if (existing.senderId !== user.id) {
      res.status(403).json({ ok: false, error: "You do not have permission to cancel this request." });
      return;
    }
    if (existing.status !== "pending") {
      res.status(409).json({ ok: false, error: "This friend request is no longer pending." });
      return;
    }

    await store.cancelFriendRequest(existing.id, user.id);
    res.json({ ok: true });
  });

  router.delete("/api/friends/:friendUserId", requireCsrf, async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;

    const removed = await store.removeFriendship(user.id, req.params.friendUserId);
    if (!removed) {
      res.status(404).json({ ok: false, error: "Friendship not found." });
      return;
    }
    res.json({ ok: true });
  });

  return router;
}
