import express, { type Request, type Response, type Router } from "express";
import { PUBLIC_GAME_CATALOG } from "@ctp/shared";
import { z } from "zod";
import type { AuthConfig } from "../auth/config.js";
import { safeEqualHex, sha256WithSecret } from "../auth/crypto.js";
import { requireCsrf, resolveUserFromRequest } from "../auth/routes.js";
import type { GameServerRecord, IDataStore, UserRecord } from "../db/types.js";
import type { NotifyUserFn } from "../notifications/routes.js";

export const SERVER_REGIONS = ["Global", "Asia", "Europe", "North America", "South America"] as const;

const createServerSchema = z
  .object({
    name: z.string().trim().min(2, "Server name must be at least 2 characters.").max(48, "Server name max 48 characters."),
    description: z.string().trim().max(240, "Description max 240 characters.").optional().default(""),
    gameId: z.string().trim().min(1).max(60),
    iconKey: z.string().trim().min(1).max(32).optional().default("shield"),
    visibility: z.enum(["public", "private", "friends_only"]).optional().default("public"),
    maxPlayers: z.number().int().min(2).max(100).optional().default(16),
    region: z.string().trim().min(2).max(32).optional().default("Global"),
    password: z.string().max(64).optional().default(""),
  })
  .strict();

const updateServerSchema = z
  .object({
    name: z.string().trim().min(2).max(48).optional(),
    description: z.string().trim().max(240).optional(),
    gameId: z.string().trim().min(1).max(60).optional(),
    iconKey: z.string().trim().min(1).max(32).optional(),
    visibility: z.enum(["public", "private", "friends_only"]).optional(),
    maxPlayers: z.number().int().min(2).max(100).optional(),
    region: z.string().trim().min(2).max(32).optional(),
    password: z.string().max(64).optional(),
    clearPassword: z.boolean().optional(),
  })
  .strict();

const joinServerSchema = z
  .object({
    password: z.string().max(64).optional(),
    inviteCode: z.string().trim().max(32).optional(),
  })
  .strict();

export function createServersRouter(opts: {
  store: IDataStore;
  getConfig: () => AuthConfig;
  isUserOnline?: (userId: string) => boolean;
  isRoomActive?: (roomCode: string) => boolean;
  emitServersUpdated?: () => void;
  emitServerChatEvent?: (serverId: string, event: string, payload: unknown) => void;
  notifyUser?: NotifyUserFn;
}): Router {
  const { store, getConfig, isUserOnline, isRoomActive, emitServersUpdated, emitServerChatEvent, notifyUser } = opts;
  const router = express.Router();

  const gameNameMap = new Map(PUBLIC_GAME_CATALOG.map((g) => [g.id, g.name]));

  const checkOnline = (userId: string, lastSeenAt: string): boolean => {
    if (isUserOnline?.(userId)) return true;
    const ts = Date.parse(lastSeenAt);
    return Number.isFinite(ts) && Date.now() - ts < 90_000;
  };

  async function requireUser(req: Request, res: Response): Promise<UserRecord | null> {
    const user = await resolveUserFromRequest(req, store, getConfig());
    if (!user) {
      res.status(401).json({ ok: false, error: "Sign in required to use Servers." });
      return null;
    }
    return user;
  }

  async function summarizeServer(s: GameServerRecord, viewerId: string | null) {
    const [members, owner] = await Promise.all([
      store.listGameServerMembers(s.id),
      store.getUserById(s.ownerId),
    ]);
    const onlineCount = members.filter((m) => checkOnline(m.userId, m.lastSeenAt)).length;
    const isMember = viewerId ? members.some((m) => m.userId === viewerId) : false;
    const isOwner = viewerId ? s.ownerId === viewerId : false;

    const activeRoomCode =
      s.activeRoomCode && (!isRoomActive || isRoomActive(s.activeRoomCode))
        ? s.activeRoomCode
        : null;

    return {
      id: s.id,
      name: s.name,
      description: s.description,
      gameId: s.gameId,
      gameName: gameNameMap.get(s.gameId) ?? s.gameId,
      iconKey: s.iconKey,
      visibility: s.visibility,
      maxPlayers: s.maxPlayers,
      memberCount: members.length,
      onlineCount,
      region: s.region,
      hasPassword: Boolean(s.passwordHash),
      activeRoomCode,
      ownerId: s.ownerId,
      ownerDisplayName: owner?.displayName ?? "Host",
      isMember,
      isOwner,
      inviteCode: isOwner || (isMember && s.visibility !== "private") ? s.inviteCode : undefined,
      createdAt: s.createdAt,
    };
  }

  router.get("/api/servers", async (req, res) => {
    const cutoff = new Date(Date.now() - 15 * 60 * 1000).toISOString();
    await store.pruneInactiveGameServers(cutoff).catch(() => 0);

    const cfg = getConfig();
    const viewer = await resolveUserFromRequest(req, store, cfg);

    const q = typeof req.query.q === "string" ? req.query.q.trim().toLowerCase() : "";
    const gameFilter = typeof req.query.game === "string" ? req.query.game.trim() : "";
    const regionFilter = typeof req.query.region === "string" ? req.query.region.trim() : "";
    const openSlotsOnly = req.query.openSlots === "1" || req.query.openSlots === "true";

    const allServers = await store.listAllGameServers();

    const visibleDiscover: GameServerRecord[] = [];
    for (const s of allServers) {
      if (s.visibility === "private") continue; // Private servers never appear in public search
      if (s.visibility === "friends_only") {
        if (!viewer) continue;
        if (s.ownerId !== viewer.id && !(await store.areFriends(viewer.id, s.ownerId))) continue;
      }
      if (gameFilter && s.gameId !== gameFilter) continue;
      if (regionFilter && s.region.toLowerCase() !== regionFilter.toLowerCase()) continue;
      if (q) {
        const gName = (gameNameMap.get(s.gameId) ?? s.gameId).toLowerCase();
        if (
          !s.name.toLowerCase().includes(q) &&
          !s.description.toLowerCase().includes(q) &&
          !gName.includes(q)
        ) {
          continue;
        }
      }
      visibleDiscover.push(s);
    }

    const discoverSummaries = (
      await Promise.all(visibleDiscover.map((s) => summarizeServer(s, viewer?.id ?? null)))
    ).filter((s) => (!openSlotsOnly ? true : s.memberCount < s.maxPlayers));

    const myRaw = viewer ? await store.listGameServersForUser(viewer.id) : [];
    const mySummaries = await Promise.all(myRaw.map((s) => summarizeServer(s, viewer?.id ?? null)));

    res.json({
      discoverServers: discoverSummaries,
      myServers: mySummaries,
    });
  });

  router.get("/api/servers/:id", async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;

    const server = await store.getGameServerById(String(req.params.id ?? ""));
    if (!server) {
      res.status(404).json({ ok: false, error: "Server not found." });
      return;
    }

    const inviteParam = typeof req.query.invite === "string" ? req.query.invite.trim() : "";
    const validInvite = Boolean(inviteParam && inviteParam === server.inviteCode);
    const isMember = await store.isGameServerMember(server.id, user.id);

    if (server.visibility === "private" && !isMember && !validInvite) {
      res.status(403).json({ ok: false, error: "This server is private. An invite link is required." });
      return;
    }
    if (
      server.visibility === "friends_only" &&
      !isMember &&
      !validInvite &&
      server.ownerId !== user.id &&
      !(await store.areFriends(user.id, server.ownerId))
    ) {
      res.status(403).json({ ok: false, error: "This server is friends-only." });
      return;
    }

    const [summary, members] = await Promise.all([
      summarizeServer(server, user.id),
      store.listGameServerMembers(server.id),
    ]);

    res.json({
      server: summary,
      members: members.map((m) => ({
        userId: m.userId,
        playerId: m.playerId,
        displayName: m.displayName,
        avatarKey: m.avatarKey,
        role: m.role,
        online: checkOnline(m.userId, m.lastSeenAt),
        joinedAt: m.joinedAt,
      })),
    });
  });

  router.post("/api/servers", requireCsrf, async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;

    const parsed = createServerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: parsed.error.issues[0]?.message || "Invalid server configuration." });
      return;
    }

    const { name, description, gameId, iconKey, visibility, maxPlayers, region, password } = parsed.data;
    if (!gameNameMap.has(gameId)) {
      res.status(400).json({ ok: false, error: "Selected game is not valid." });
      return;
    }

    const cfg = getConfig();
    const cleanedPwd = password.trim();
    const passwordHash =
      visibility === "private" && cleanedPwd
        ? sha256WithSecret(`srv:${cleanedPwd}`, cfg.sessionSecret)
        : null;

    const created = await store.createGameServer({
      name,
      description,
      gameId,
      iconKey,
      visibility,
      maxPlayers,
      region,
      passwordHash,
      ownerId: user.id,
    });

    emitServersUpdated?.();
    const summary = await summarizeServer(created, user.id);
    res.status(201).json({ ok: true, server: summary });
  });

  router.patch("/api/servers/:id", requireCsrf, async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;

    const server = await store.getGameServerById(String(req.params.id ?? ""));
    if (!server) {
      res.status(404).json({ ok: false, error: "Server not found." });
      return;
    }
    if (server.ownerId !== user.id) {
      res.status(403).json({ ok: false, error: "Only the server owner can edit this server." });
      return;
    }

    const parsed = updateServerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: parsed.error.issues[0]?.message || "Invalid server update." });
      return;
    }

    const patch: Parameters<IDataStore["updateGameServer"]>[1] = {};
    if (parsed.data.name !== undefined) patch.name = parsed.data.name;
    if (parsed.data.description !== undefined) patch.description = parsed.data.description;
    if (parsed.data.gameId !== undefined) {
      if (!gameNameMap.has(parsed.data.gameId)) {
        res.status(400).json({ ok: false, error: "Selected game is not valid." });
        return;
      }
      patch.gameId = parsed.data.gameId;
    }
    if (parsed.data.iconKey !== undefined) patch.iconKey = parsed.data.iconKey;
    if (parsed.data.visibility !== undefined) patch.visibility = parsed.data.visibility;
    if (parsed.data.maxPlayers !== undefined) patch.maxPlayers = parsed.data.maxPlayers;
    if (parsed.data.region !== undefined) patch.region = parsed.data.region;

    const cfg = getConfig();
    if (parsed.data.clearPassword) {
      patch.passwordHash = null;
    } else if (parsed.data.password && parsed.data.password.trim()) {
      patch.passwordHash = sha256WithSecret(`srv:${parsed.data.password.trim()}`, cfg.sessionSecret);
    }

    const updated = await store.updateGameServer(server.id, patch);
    emitServersUpdated?.();
    res.json({ ok: true, server: updated ? await summarizeServer(updated, user.id) : null });
  });

  router.delete("/api/servers/:id", requireCsrf, async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;

    const server = await store.getGameServerById(String(req.params.id ?? ""));
    if (!server) {
      res.status(404).json({ ok: false, error: "Server not found." });
      return;
    }
    if (server.ownerId !== user.id) {
      res.status(403).json({ ok: false, error: "Only the server owner can delete this server." });
      return;
    }

    await store.deleteGameServer(server.id);
    emitServersUpdated?.();
    res.json({ ok: true });
  });

  router.post("/api/servers/:id/join", requireCsrf, async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;

    const server = await store.getGameServerById(String(req.params.id ?? ""));
    if (!server) {
      res.status(404).json({ ok: false, error: "Server not found." });
      return;
    }

    if (await store.isGameServerMember(server.id, user.id)) {
      res.status(409).json({ ok: false, error: "You are already a member of this server." });
      return;
    }

    const members = await store.listGameServerMembers(server.id);
    if (members.length >= server.maxPlayers) {
      res.status(409).json({ ok: false, error: "This server is full." });
      return;
    }

    const parsed = joinServerSchema.safeParse(req.body ?? {});
    const password = parsed.success ? parsed.data.password?.trim() ?? "" : "";
    const inviteCode = parsed.success ? parsed.data.inviteCode?.trim() ?? "" : "";
    const validInvite = Boolean(inviteCode && inviteCode === server.inviteCode);

    if (server.visibility === "friends_only") {
      const isFriend = server.ownerId === user.id || (await store.areFriends(user.id, server.ownerId));
      if (!isFriend && !validInvite) {
        res.status(403).json({ ok: false, error: "Only the owner's friends or invited players can join this server." });
        return;
      }
    }

    if (server.visibility === "private" && !validInvite) {
      if (server.passwordHash) {
        const cfg = getConfig();
        const attempt = sha256WithSecret(`srv:${password}`, cfg.sessionSecret);
        if (!password || !safeEqualHex(attempt, server.passwordHash)) {
          res.status(403).json({ ok: false, error: "Incorrect server password." });
          return;
        }
      } else {
        res.status(403).json({ ok: false, error: "This private server requires an invite link." });
        return;
      }
    }

    await store.addGameServerMember(server.id, user.id, "member");
    await store.touchGameServerActivity(server.id);
    emitServersUpdated?.();
    if (server.ownerId !== user.id) {
      void notifyUser?.({
        userId: server.ownerId,
        category: "servers",
        type: "server_member_joined",
        title: "New Server Member",
        body: `${user.displayName} joined ${server.name}.`,
        link: "/servers",
        actorId: user.id,
        actorDisplayName: user.displayName,
        actorAvatarKey: user.avatarKey,
        dedupeKey: `srv_join:${server.id}:${user.id}`,
      }).catch(() => {});
    }
    res.json({ ok: true });
  });

  router.post("/api/servers/:id/leave", requireCsrf, async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;

    const server = await store.getGameServerById(String(req.params.id ?? ""));
    if (!server) {
      res.status(404).json({ ok: false, error: "Server not found." });
      return;
    }
    if (server.ownerId === user.id) {
      res.status(400).json({ ok: false, error: "Server owners cannot leave. Delete or close the server instead." });
      return;
    }

    const removed = await store.removeGameServerMember(server.id, user.id);
    if (!removed) {
      res.status(404).json({ ok: false, error: "You are not a member of this server." });
      return;
    }

    emitServersUpdated?.();
    res.json({ ok: true });
  });

  router.delete("/api/servers/:id/members/:targetUserId", requireCsrf, async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;

    const server = await store.getGameServerById(String(req.params.id ?? ""));
    if (!server) {
      res.status(404).json({ ok: false, error: "Server not found." });
      return;
    }
    if (server.ownerId !== user.id) {
      res.status(403).json({ ok: false, error: "Only the server owner can remove members." });
      return;
    }
    const targetUserId = String(req.params.targetUserId ?? "");
    if (targetUserId === server.ownerId) {
      res.status(400).json({ ok: false, error: "Cannot remove the server owner." });
      return;
    }

    const removed = await store.removeGameServerMember(server.id, targetUserId);
    if (!removed) {
      res.status(404).json({ ok: false, error: "Member not found." });
      return;
    }

    emitServersUpdated?.();
    res.json({ ok: true });
  });

  router.post("/api/servers/:id/active-room", requireCsrf, async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;

    const server = await store.getGameServerById(String(req.params.id ?? ""));
    if (!server) {
      res.status(404).json({ ok: false, error: "Server not found." });
      return;
    }
    if (server.ownerId !== user.id) {
      res.status(403).json({ ok: false, error: "Only the server host can start the match." });
      return;
    }

    const rawCode =
      typeof (req.body as { roomCode?: unknown })?.roomCode === "string"
        ? (req.body as { roomCode: string }).roomCode.trim().toUpperCase()
        : null;

    await store.updateGameServer(server.id, { activeRoomCode: rawCode || null });
    emitServersUpdated?.();
    if (rawCode) {
      const members = await store.listGameServerMembers(server.id);
      for (const m of members) {
        if (m.userId === user.id) continue;
        void notifyUser?.({
          userId: m.userId,
          category: "servers",
          type: "server_match_started",
          title: "Server Match Started",
          body: `${user.displayName} started a match in ${server.name} (Room ${rawCode}).`,
          link: `/r/${encodeURIComponent(rawCode)}`,
          actorId: user.id,
          actorDisplayName: user.displayName,
          actorAvatarKey: user.avatarKey,
          dedupeKey: `srv_match:${server.id}:${rawCode}:${m.userId}`,
        }).catch(() => {});
      }
    }
    res.json({ ok: true, activeRoomCode: rawCode || null });
  });

  router.get("/api/servers/:id/messages", async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;

    const serverId = String(req.params.id ?? "");
    const server = await store.getGameServerById(serverId);
    if (!server) {
      res.status(404).json({ ok: false, error: "Server not found." });
      return;
    }
    if (!(await store.isGameServerMember(serverId, user.id))) {
      res.status(403).json({ ok: false, error: "Only server members can read server chat." });
      return;
    }

    const messages = await store.listGameServerMessages(serverId, 60);
    res.json({ messages });
  });

  router.post("/api/servers/:id/messages", requireCsrf, async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;

    const serverId = String(req.params.id ?? "");
    const server = await store.getGameServerById(serverId);
    if (!server) {
      res.status(404).json({ ok: false, error: "Server not found." });
      return;
    }
    if (!(await store.isGameServerMember(serverId, user.id))) {
      res.status(403).json({ ok: false, error: "Only server members can chat in this server." });
      return;
    }

    const lim = await store.checkAndIncrementRateLimit(`schat:send:${user.id}`, 30, 30_000);
    if (!lim.allowed) {
      res.status(429).json({ ok: false, error: "Sending too fast. Slow down a moment." });
      return;
    }

    const content = typeof (req.body as { content?: unknown })?.content === "string"
      ? (req.body as { content: string }).content.trim()
      : "";
    if (!content || content.length > 1000) {
      res.status(400).json({ ok: false, error: "Message must be 1–1000 characters." });
      return;
    }

    const message = await store.createGameServerMessage(serverId, user.id, content);
    emitServerChatEvent?.(serverId, "server_chat:message", message);
    res.status(201).json({ ok: true, message });
  });

  return router;
}
