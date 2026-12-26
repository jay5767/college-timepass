import express, { type Request, type Response, type Router } from "express";
import { z } from "zod";
import type { AuthConfig } from "../auth/config.js";
import { requireCsrf, resolveUserFromRequest } from "../auth/routes.js";
import type { IDataStore, UserRecord } from "../db/types.js";
import type { NotifyUserFn } from "../notifications/routes.js";

const requestBodySchema = z
  .object({
    targetUserId: z.string().min(1).max(100).optional(),
    playerId: z.string().trim().min(6).max(16).optional(),
    username: z.string().trim().min(2).max(16).optional(),
  })
  .strict();

export interface FriendRoomInvitePayload {
  inviteId: string;
  roomCode: string;
  gameId: string;
  gameName: string;
  fromUserId: string;
  fromPlayerId: string;
  fromDisplayName: string;
  fromAvatarKey: string;
  createdAt: string;
}

const inviteBodySchema = z
  .object({
    targetUserId: z.string().min(1).max(100),
    roomCode: z.string().trim().min(3).max(12),
    gameId: z.string().trim().min(1).max(60).optional(),
    gameName: z.string().trim().min(1).max(80).optional(),
  })
  .strict();

export function createFriendsRouter(opts: {
  store: IDataStore;
  getConfig: () => AuthConfig;
  isUserOnline?: (userId: string) => boolean;
  emitRoomInviteToUser?: (targetUserId: string, payload: FriendRoomInvitePayload) => boolean;
  notifyUser?: NotifyUserFn;
}): Router {
  const { store, getConfig, isUserOnline, emitRoomInviteToUser, notifyUser } = opts;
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
        playerId: f.playerId,
        displayName: f.displayName,
        avatarKey: f.avatarKey,
        online: checkOnline(f.userId, f.lastSeenAt),
        friendsSince: f.friendsSince,
      })),
      incoming: incoming.map((r) => ({
        id: r.id,
        userId: r.userId,
        playerId: r.playerId,
        displayName: r.displayName,
        avatarKey: r.avatarKey,
        online: checkOnline(r.userId, r.lastSeenAt),
        createdAt: r.createdAt,
      })),
      outgoing: outgoing.map((r) => ({
        id: r.id,
        userId: r.userId,
        playerId: r.playerId,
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

    const rawParam =
      typeof req.query.q === "string"
        ? req.query.q
        : typeof req.query.username === "string"
          ? req.query.username
          : "";
    const raw = rawParam.trim();
    const strippedId = raw.replace(/^(#|id:)/i, "").trim();
    const isIdQuery = /^\d{6,12}$/.test(strippedId);

    if (!isIdQuery && (raw.length < 2 || raw.length > 16 || !/^[a-zA-Z0-9 ]+$/.test(raw))) {
      res.status(400).json({
        ok: false,
        error: "Enter a Player ID (e.g. 54829103) or exact username (2–16 letters, numbers, or spaces).",
      });
      return;
    }

    const matches = await store.findUsersByQuery(raw);
    if (matches.length === 0) {
      res.json({ results: [] });
      return;
    }

    const others = matches.filter((m) => m.id !== user.id);
    if (others.length === 0) {
      res.json({ results: [], selfMatch: true });
      return;
    }

    const results = await Promise.all(
      others.map(async (found) => {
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

        return {
          userId: found.id,
          playerId: found.playerId,
          displayName: found.displayName,
          avatarKey: found.avatarKey,
          online: checkOnline(found.id, found.lastSeenAt),
          relationStatus,
          requestId,
        };
      })
    );

    res.json({ results });
  });

  router.post("/api/friends/request", requireCsrf, async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;

    const parsed = requestBodySchema.safeParse(req.body);
    if (!parsed.success || (!parsed.data.targetUserId && !parsed.data.playerId && !parsed.data.username)) {
      res.status(400).json({ ok: false, error: "Target Player ID, username, or user ID is required." });
      return;
    }

    const target = parsed.data.targetUserId
      ? await store.getUserById(parsed.data.targetUserId)
      : parsed.data.playerId
        ? await store.getUserByPlayerId(parsed.data.playerId)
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
    void notifyUser?.({
      userId: target.id,
      category: "friends",
      type: "friend_request",
      title: "New Friend Request",
      body: `${user.displayName} sent you a friend request.`,
      link: "/friends?tab=requests",
      actorId: user.id,
      actorDisplayName: user.displayName,
      actorAvatarKey: user.avatarKey,
      dedupeKey: `friend_req:${created.id}`,
    }).catch(() => {});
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
    void notifyUser?.({
      userId: existing.senderId,
      category: "friends",
      type: "friend_accepted",
      title: "Friend Request Accepted",
      body: `${user.displayName} accepted your friend request.`,
      link: "/friends",
      actorId: user.id,
      actorDisplayName: user.displayName,
      actorAvatarKey: user.avatarKey,
      dedupeKey: `friend_acc:${existing.id}`,
    }).catch(() => {});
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

  router.post("/api/friends/invite", requireCsrf, async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;

    const parsed = inviteBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: "Invalid invite request." });
      return;
    }

    const { targetUserId, roomCode, gameId, gameName } = parsed.data;
    if (targetUserId === user.id) {
      res.status(400).json({ ok: false, error: "You cannot invite yourself." });
      return;
    }

    const isFriend = await store.areFriends(user.id, targetUserId);
    if (!isFriend) {
      res.status(403).json({ ok: false, error: "You can only invite your friends." });
      return;
    }

    const payload: FriendRoomInvitePayload = {
      inviteId: `${user.id}:${roomCode.toUpperCase()}:${Date.now()}`,
      roomCode: roomCode.toUpperCase(),
      gameId: gameId ?? "",
      gameName: gameName ?? "RAGNAROK Room",
      fromUserId: user.id,
      fromPlayerId: user.playerId,
      fromDisplayName: user.displayName,
      fromAvatarKey: user.avatarKey,
      createdAt: new Date().toISOString(),
    };

    const delivered = emitRoomInviteToUser?.(targetUserId, payload) ?? false;
    res.json({ ok: true, delivered });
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
