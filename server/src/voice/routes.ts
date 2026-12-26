import express, { type Request, type Response, type Router } from "express";
import { AccessToken } from "livekit-server-sdk";
import { z } from "zod";
import type { AuthConfig } from "../auth/config.js";
import { requireCsrf, resolveUserFromRequest } from "../auth/routes.js";
import type { IDataStore, UserRecord, VoiceChannelRecord } from "../db/types.js";
import type { NotifyUserFn } from "../notifications/routes.js";

export interface LiveKitConfig {
  url: string;
  apiKey: string;
  apiSecret: string;
}

export interface VoiceParticipantSummary {
  userId: string;
  playerId: string;
  displayName: string;
  avatarKey: string;
  joinedAt: string;
}

export class VoicePresenceRegistry {
  // channelId -> (userId -> { info, socketIds })
  private channels = new Map<
    string,
    Map<string, { info: VoiceParticipantSummary; socketIds: Set<string> }>
  >();

  join(channelId: string, user: UserRecord, socketId?: string): VoiceParticipantSummary[] {
    let room = this.channels.get(channelId);
    if (!room) {
      room = new Map();
      this.channels.set(channelId, room);
    }
    const existing = room.get(user.id);
    if (existing) {
      existing.info.displayName = user.displayName;
      existing.info.avatarKey = user.avatarKey;
      if (socketId) existing.socketIds.add(socketId);
    } else {
      const socketIds = new Set<string>();
      if (socketId) socketIds.add(socketId);
      room.set(user.id, {
        info: {
          userId: user.id,
          playerId: user.playerId,
          displayName: user.displayName,
          avatarKey: user.avatarKey,
          joinedAt: new Date().toISOString(),
        },
        socketIds,
      });
    }
    return this.list(channelId);
  }

  leave(channelId: string, userId: string, socketId?: string): boolean {
    const room = this.channels.get(channelId);
    if (!room) return false;
    const entry = room.get(userId);
    if (!entry) return false;
    if (socketId) {
      entry.socketIds.delete(socketId);
      if (entry.socketIds.size > 0) return false;
    }
    room.delete(userId);
    if (room.size === 0) {
      this.channels.delete(channelId);
    }
    return true;
  }

  leaveAllForSocket(socketId: string): string[] {
    const affected: string[] = [];
    for (const [channelId, room] of this.channels.entries()) {
      for (const [userId, entry] of room.entries()) {
        if (entry.socketIds.has(socketId)) {
          entry.socketIds.delete(socketId);
          if (entry.socketIds.size === 0) {
            room.delete(userId);
            affected.push(channelId);
          }
        }
      }
      if (room.size === 0) {
        this.channels.delete(channelId);
      }
    }
    return affected;
  }

  clearChannel(channelId: string): void {
    this.channels.delete(channelId);
  }

  list(channelId: string): VoiceParticipantSummary[] {
    const room = this.channels.get(channelId);
    if (!room) return [];
    return Array.from(room.values()).map((v) => v.info);
  }

  hasUser(channelId: string, userId: string): boolean {
    return this.channels.get(channelId)?.has(userId) ?? false;
  }

  count(channelId: string): number {
    return this.channels.get(channelId)?.size ?? 0;
  }

  activeChannelIds(): string[] {
    const ids: string[] = [];
    for (const [channelId, room] of this.channels.entries()) {
      if (room.size > 0) ids.push(channelId);
    }
    return ids;
  }
}

export function readLiveKitConfigFromEnv(): LiveKitConfig | null {
  const url = (process.env.LIVEKIT_URL ?? "").trim();
  const apiKey = (process.env.LIVEKIT_API_KEY ?? "").trim();
  const apiSecret = (process.env.LIVEKIT_API_SECRET ?? "").trim();
  if (!url || !apiKey || !apiSecret) return null;
  return { url, apiKey, apiSecret };
}

const createChannelSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Channel name must be at least 2 characters.")
      .max(48, "Channel name max 48 characters."),
    description: z.string().trim().max(220, "Description max 220 characters.").optional().default(""),
    visibility: z.enum(["public", "private"]).optional().default("public"),
    maxParticipants: z.number().int().min(2).max(50).optional().default(8),
    iconKey: z.string().trim().min(1).max(32).optional().default("mic"),
  })
  .strict();

const updateChannelSchema = z
  .object({
    name: z.string().trim().min(2).max(48).optional(),
    description: z.string().trim().max(220).optional(),
    visibility: z.enum(["public", "private"]).optional(),
    maxParticipants: z.number().int().min(2).max(50).optional(),
    iconKey: z.string().trim().min(1).max(32).optional(),
  })
  .strict();

const tokenRequestSchema = z
  .object({
    inviteCode: z.string().trim().max(32).optional(),
  })
  .strict();

const inviteUserSchema = z
  .object({
    targetUserId: z.string().trim().min(1).max(128),
  })
  .strict();

const joinInviteSchema = z
  .object({
    inviteCode: z.string().trim().min(4).max(32),
  })
  .strict();

const createServerChannelSchema = z
  .object({
    name: z.string().trim().min(2, "Channel name min 2 characters.").max(40, "Channel name max 40 characters."),
    description: z.string().trim().max(160).optional().default(""),
    type: z.enum(["voice", "text"]),
    maxParticipants: z.number().int().min(2).max(50).optional().default(16),
  })
  .strict();

const updateServerChannelSchema = z
  .object({
    name: z.string().trim().min(2).max(40).optional(),
    description: z.string().trim().max(160).optional(),
    maxParticipants: z.number().int().min(2).max(50).optional(),
  })
  .strict();

const channelMessageSchema = z
  .object({
    content: z.string().trim().min(1, "Message cannot be empty.").max(1000, "Message max 1000 characters."),
  })
  .strict();

const DEFAULT_SERVER_CHANNELS: Array<{ name: string; description: string; type: "voice" | "text"; category: string }> = [
  { name: "General", description: "Main squad voice lounge", type: "voice", category: "VOICE CHANNELS" },
  { name: "Gaming", description: "Active match comms & callouts", type: "voice", category: "VOICE CHANNELS" },
  { name: "Chill Zone", description: "Hangout and music chat", type: "voice", category: "VOICE CHANNELS" },
  { name: "Competitive", description: "Focused ranked voice channel", type: "voice", category: "VOICE CHANNELS" },
  { name: "General", description: "Server-wide discussion", type: "text", category: "TEXT CHANNELS" },
  { name: "Announcements", description: "Updates and match schedules", type: "text", category: "TEXT CHANNELS" },
  { name: "Memes", description: "Clips, highlights & banter", type: "text", category: "TEXT CHANNELS" },
];

export function createVoiceRouter(opts: {
  store: IDataStore;
  getConfig: () => AuthConfig;
  presence: VoicePresenceRegistry;
  getLiveKitConfig?: () => LiveKitConfig | null;
  emitVoiceUpdated?: (channelId?: string) => void;
  emitServerChannelChatEvent?: (serverId: string, event: string, payload: unknown) => void;
  notifyUser?: NotifyUserFn;
}): Router {
  const {
    store,
    getConfig,
    presence,
    getLiveKitConfig = readLiveKitConfigFromEnv,
    emitVoiceUpdated,
    emitServerChannelChatEvent,
    notifyUser,
  } = opts;
  const router = express.Router();

  async function ensureDefaultServerChannels(serverId: string) {
    const existing = await store.listServerChannels(serverId);
    if (existing.length > 0) return existing;
    const created = [];
    for (let i = 0; i < DEFAULT_SERVER_CHANNELS.length; i += 1) {
      const def = DEFAULT_SERVER_CHANNELS[i];
      created.push(
        await store.createServerChannel({
          serverId,
          name: def.name,
          description: def.description,
          type: def.type,
          category: def.category,
          position: i,
          maxParticipants: 16,
        })
      );
    }
    return created;
  }

  async function requireUser(req: Request, res: Response): Promise<UserRecord | null> {
    const user = await resolveUserFromRequest(req, store, getConfig());
    if (!user) {
      res.status(401).json({ ok: false, error: "Sign in required to use Voice Channels." });
      return null;
    }
    return user;
  }

  async function canAccessChannel(
    channel: VoiceChannelRecord,
    userId: string,
    inviteCode?: string
  ): Promise<boolean> {
    if (channel.visibility === "public") return true;
    if (channel.ownerId === userId) return true;
    if (inviteCode && inviteCode.trim() === channel.inviteCode) return true;
    return store.isVoiceChannelMember(channel.id, userId);
  }

  async function summarizeChannel(c: VoiceChannelRecord, viewerId: string | null) {
    const [owner, isMember] = await Promise.all([
      store.getUserById(c.ownerId),
      viewerId ? store.isVoiceChannelMember(c.id, viewerId) : Promise.resolve(false),
    ]);
    const isOwner = viewerId ? c.ownerId === viewerId : false;
    const activeParticipants = presence.list(c.id);
    return {
      id: c.id,
      name: c.name,
      description: c.description,
      iconKey: c.iconKey,
      visibility: c.visibility,
      maxParticipants: c.maxParticipants,
      ownerId: c.ownerId,
      ownerDisplayName: owner?.displayName ?? "Host",
      ownerAvatarKey: owner?.avatarKey ?? "pixel-1",
      inviteCode: isOwner || isMember ? c.inviteCode : undefined,
      isOwner,
      isMember,
      activeCount: activeParticipants.length,
      activeParticipants,
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
    };
  }

  router.get("/api/voice/channels", async (req, res) => {
    const viewer = await resolveUserFromRequest(req, store, getConfig());
    const all = await store.listAllVoiceChannels();
    const myChannelIds = viewer
      ? new Set((await store.listVoiceChannelsForUser(viewer.id)).map((c) => c.id))
      : new Set<string>();

    const visible = all.filter(
      (c) => c.visibility === "public" || (viewer && (c.ownerId === viewer.id || myChannelIds.has(c.id)))
    );
    const summarized = await Promise.all(visible.map((c) => summarizeChannel(c, viewer?.id ?? null)));
    return res.json({ ok: true, channels: summarized });
  });

  router.post("/api/voice/channels", requireCsrf, async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    const rl = await store.checkAndIncrementRateLimit(`voice_create:${user.id}`, 10, 60_000);
    if (!rl.allowed) {
      return res.status(429).json({ ok: false, error: "Too many channels created. Please wait a moment." });
    }
    const parsed = createChannelSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ ok: false, error: parsed.error.issues[0]?.message ?? "Invalid channel data." });
    }

    const channel = await store.createVoiceChannel({
      name: parsed.data.name,
      description: parsed.data.description,
      iconKey: parsed.data.iconKey,
      visibility: parsed.data.visibility,
      maxParticipants: parsed.data.maxParticipants,
      ownerId: user.id,
    });
    emitVoiceUpdated?.(channel.id);
    const summary = await summarizeChannel(channel, user.id);
    return res.status(201).json({ ok: true, channel: summary });
  });

  router.post("/api/voice/channels/join-by-invite", requireCsrf, async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    const parsed = joinInviteSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ ok: false, error: "Invalid invite code." });
    }
    const channel = await store.getVoiceChannelByInviteCode(parsed.data.inviteCode);
    if (!channel) {
      return res.status(404).json({ ok: false, error: "Voice channel invite not found." });
    }
    await store.addVoiceChannelMember(channel.id, user.id, "member");
    emitVoiceUpdated?.(channel.id);
    const summary = await summarizeChannel(channel, user.id);
    return res.json({ ok: true, channel: summary });
  });

  router.get("/api/voice/channels/:id", async (req, res) => {
    const user = await resolveUserFromRequest(req, store, getConfig());
    const channel = await store.getVoiceChannelById(req.params.id);
    if (!channel) return res.status(404).json({ ok: false, error: "Voice channel not found." });

    const inviteCode = typeof req.query.invite === "string" ? req.query.invite : undefined;
    if (channel.visibility === "private") {
      if (!user || !(await canAccessChannel(channel, user.id, inviteCode))) {
        return res.status(403).json({ ok: false, error: "This voice channel is private." });
      }
    }
    const [summary, members] = await Promise.all([
      summarizeChannel(channel, user?.id ?? null),
      store.listVoiceChannelMembers(channel.id),
    ]);
    return res.json({ ok: true, channel: summary, members });
  });

  router.patch("/api/voice/channels/:id", requireCsrf, async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    const channel = await store.getVoiceChannelById(req.params.id);
    if (!channel) return res.status(404).json({ ok: false, error: "Voice channel not found." });
    if (channel.ownerId !== user.id) {
      return res.status(403).json({ ok: false, error: "Only the channel owner can edit settings." });
    }
    const parsed = updateChannelSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ ok: false, error: parsed.error.issues[0]?.message ?? "Invalid channel update." });
    }
    const updated = await store.updateVoiceChannel(channel.id, parsed.data);
    if (!updated) return res.status(404).json({ ok: false, error: "Voice channel not found." });
    emitVoiceUpdated?.(channel.id);
    return res.json({ ok: true, channel: await summarizeChannel(updated, user.id) });
  });

  router.delete("/api/voice/channels/:id", requireCsrf, async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    const channel = await store.getVoiceChannelById(req.params.id);
    if (!channel) return res.status(404).json({ ok: false, error: "Voice channel not found." });
    if (channel.ownerId !== user.id) {
      return res.status(403).json({ ok: false, error: "Only the channel owner can delete this channel." });
    }
    await store.deleteVoiceChannel(channel.id);
    presence.clearChannel(channel.id);
    emitVoiceUpdated?.(channel.id);
    return res.json({ ok: true });
  });

  router.post("/api/voice/channels/:id/invite", requireCsrf, async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    const channel = await store.getVoiceChannelById(req.params.id);
    if (!channel) return res.status(404).json({ ok: false, error: "Voice channel not found." });
    if (channel.ownerId !== user.id) {
      return res.status(403).json({ ok: false, error: "Only the channel owner can invite users." });
    }
    const parsed = inviteUserSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ ok: false, error: "Invalid user." });
    }
    const target = await store.getUserById(parsed.data.targetUserId);
    if (!target || target.isDisabled) {
      return res.status(404).json({ ok: false, error: "Player not found." });
    }
    await store.addVoiceChannelMember(channel.id, target.id, "member");
    emitVoiceUpdated?.(channel.id);
    void notifyUser?.({
      userId: target.id,
      category: "voice",
      type: "voice_invite",
      title: "Voice Channel Invite",
      body: `${user.displayName} invited you to join ${channel.name}.`,
      link: `/voice?invite=${encodeURIComponent(channel.inviteCode)}`,
      actorId: user.id,
      actorDisplayName: user.displayName,
      actorAvatarKey: user.avatarKey,
      dedupeKey: `voice_inv:${channel.id}:${target.id}`,
    }).catch(() => {});
    return res.json({ ok: true });
  });

  router.post("/api/voice/channels/:id/token", requireCsrf, async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    const rl = await store.checkAndIncrementRateLimit(`voice_token:${user.id}`, 25, 60_000);
    if (!rl.allowed) {
      return res.status(429).json({ ok: false, error: "Too many voice connection attempts. Please wait." });
    }

    const parsed = tokenRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ ok: false, error: "Invalid token request." });
    }

    const isRoomVoice = req.params.id.startsWith("room:");
    const standalone = isRoomVoice ? null : await store.getVoiceChannelById(req.params.id);
    const serverCh = isRoomVoice || standalone ? null : await store.getServerChannelById(req.params.id);

    if (!isRoomVoice && !standalone && !serverCh) {
      return res.status(404).json({ ok: false, error: "Voice channel not found." });
    }

    let channelSummary: Record<string, unknown>;
    let maxParticipants = 16;

    if (isRoomVoice) {
      const code = req.params.id.slice("room:".length).trim().toUpperCase();
      if (!code || code.length > 16) {
        return res.status(400).json({ ok: false, error: "Invalid game room code." });
      }
      maxParticipants = 24;
      channelSummary = {
        id: `room:${code}`,
        name: `Room ${code} Voice`,
        description: `Live squad voice for game room ${code}`,
        iconKey: "swords",
        visibility: "private",
        maxParticipants,
        ownerId: user.id,
        isOwner: false,
        isMember: true,
        activeCount: presence.count(`room:${code}`),
        activeParticipants: presence.list(`room:${code}`),
      };
    } else if (standalone) {
      const allowed = await canAccessChannel(standalone, user.id, parsed.data.inviteCode);
      if (!allowed) {
        return res.status(403).json({ ok: false, error: "You do not have permission to join this private channel." });
      }
      maxParticipants = standalone.maxParticipants;
      if (standalone.visibility === "private") {
        await store.addVoiceChannelMember(
          standalone.id,
          user.id,
          standalone.ownerId === user.id ? "owner" : "member"
        );
      }
      await store.touchVoiceChannelActivity(standalone.id);
      channelSummary = await summarizeChannel(standalone, user.id);
    } else {
      if (serverCh!.type !== "voice") {
        return res.status(400).json({ ok: false, error: "Cannot join a text channel with voice." });
      }
      const srv = await store.getGameServerById(serverCh!.serverId);
      if (!srv) return res.status(404).json({ ok: false, error: "Server not found." });
      const isMember = srv.ownerId === user.id || (await store.isGameServerMember(srv.id, user.id));
      if (!isMember) {
        return res.status(403).json({ ok: false, error: "Join the server first to enter its voice channels." });
      }
      maxParticipants = serverCh!.maxParticipants;
      channelSummary = {
        id: serverCh!.id,
        name: serverCh!.name,
        description: serverCh!.description,
        serverId: srv.id,
        serverName: srv.name,
        iconKey: srv.iconKey,
        visibility: srv.visibility === "public" ? "public" : "private",
        maxParticipants: serverCh!.maxParticipants,
        ownerId: srv.ownerId,
        inviteCode: srv.inviteCode,
        isOwner: srv.ownerId === user.id,
        isMember: true,
        activeCount: presence.count(serverCh!.id),
        activeParticipants: presence.list(serverCh!.id),
      };
    }

    const alreadyInRoom = presence.hasUser(req.params.id, user.id);
    if (!alreadyInRoom && presence.count(req.params.id) >= maxParticipants) {
      return res.status(409).json({ ok: false, error: "This voice channel is full." });
    }

    const lk = getLiveKitConfig();
    if (!lk) {
      return res.status(503).json({
        ok: false,
        error: "Voice service is not configured yet (LIVEKIT_URL / LIVEKIT_API_KEY / LIVEKIT_API_SECRET missing).",
      });
    }

    const roomName = `voice:${req.params.id}`;
    const at = new AccessToken(lk.apiKey, lk.apiSecret, {
      identity: user.id,
      name: user.displayName,
      metadata: JSON.stringify({
        playerId: user.playerId,
        avatarKey: user.avatarKey,
      }),
      ttl: "2h",
    });
    at.addGrant({
      roomJoin: true,
      room: roomName,
      canPublish: true,
      canSubscribe: true,
      canPublishData: false,
    });
    const token = await at.toJwt();

    return res.json({
      ok: true,
      token,
      url: lk.url,
      roomName,
      channel: channelSummary,
    });
  });

  router.post("/api/voice/channels/:id/leave", requireCsrf, async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    if (presence.leave(req.params.id, user.id)) {
      await store.touchVoiceChannelActivity(req.params.id);
      emitVoiceUpdated?.(req.params.id);
    }
    return res.json({ ok: true });
  });

  // Server Channels (Discord-style VOICE & TEXT channels inside a joined server)
  router.get("/api/voice/servers/:serverId/channels", async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    const srv = await store.getGameServerById(req.params.serverId);
    if (!srv) return res.status(404).json({ ok: false, error: "Server not found." });
    const isMember = srv.ownerId === user.id || (await store.isGameServerMember(srv.id, user.id));
    if (!isMember) {
      return res.status(403).json({ ok: false, error: "Join this server to view its channels." });
    }
    const list = await ensureDefaultServerChannels(srv.id);
    const channels = list.map((ch) => {
      const activeParticipants = ch.type === "voice" ? presence.list(ch.id) : [];
      return {
        ...ch,
        activeCount: activeParticipants.length,
        activeParticipants,
      };
    });
    return res.json({ ok: true, channels, isOwner: srv.ownerId === user.id });
  });

  router.post("/api/voice/servers/:serverId/channels", requireCsrf, async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    const srv = await store.getGameServerById(req.params.serverId);
    if (!srv) return res.status(404).json({ ok: false, error: "Server not found." });
    if (srv.ownerId !== user.id) {
      return res.status(403).json({ ok: false, error: "Only the server owner can create channels." });
    }
    const parsed = createServerChannelSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ ok: false, error: parsed.error.issues[0]?.message ?? "Invalid channel data." });
    }
    const existing = await ensureDefaultServerChannels(srv.id);
    const ch = await store.createServerChannel({
      serverId: srv.id,
      name: parsed.data.name,
      description: parsed.data.description,
      type: parsed.data.type,
      category: parsed.data.type === "voice" ? "VOICE CHANNELS" : "TEXT CHANNELS",
      position: existing.length,
      maxParticipants: parsed.data.maxParticipants,
    });
    emitVoiceUpdated?.(ch.id);
    return res.status(201).json({
      ok: true,
      channel: { ...ch, activeCount: 0, activeParticipants: [] },
    });
  });

  router.patch("/api/voice/server-channels/:channelId", requireCsrf, async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    const ch = await store.getServerChannelById(req.params.channelId);
    if (!ch) return res.status(404).json({ ok: false, error: "Channel not found." });
    const srv = await store.getGameServerById(ch.serverId);
    if (!srv || srv.ownerId !== user.id) {
      return res.status(403).json({ ok: false, error: "Only the server owner can rename channels." });
    }
    const parsed = updateServerChannelSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ ok: false, error: parsed.error.issues[0]?.message ?? "Invalid channel update." });
    }
    const updated = await store.updateServerChannel(ch.id, parsed.data);
    emitVoiceUpdated?.(ch.id);
    return res.json({ ok: true, channel: updated });
  });

  router.delete("/api/voice/server-channels/:channelId", requireCsrf, async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    const ch = await store.getServerChannelById(req.params.channelId);
    if (!ch) return res.status(404).json({ ok: false, error: "Channel not found." });
    const srv = await store.getGameServerById(ch.serverId);
    if (!srv || srv.ownerId !== user.id) {
      return res.status(403).json({ ok: false, error: "Only the server owner can delete channels." });
    }
    await store.deleteServerChannel(ch.id);
    presence.clearChannel(ch.id);
    emitVoiceUpdated?.(ch.id);
    return res.json({ ok: true });
  });

  router.get("/api/voice/server-channels/:channelId/messages", async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    const ch = await store.getServerChannelById(req.params.channelId);
    if (!ch || ch.type !== "text") {
      return res.status(404).json({ ok: false, error: "Text channel not found." });
    }
    const srv = await store.getGameServerById(ch.serverId);
    const isMember = srv && (srv.ownerId === user.id || (await store.isGameServerMember(srv.id, user.id)));
    if (!isMember) {
      return res.status(403).json({ ok: false, error: "Join this server to read channel messages." });
    }
    const messages = await store.listServerChannelMessages(ch.id, 60);
    return res.json({ ok: true, messages });
  });

  router.post("/api/voice/server-channels/:channelId/messages", requireCsrf, async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    const rl = await store.checkAndIncrementRateLimit(`srv_ch_msg:${user.id}`, 30, 30_000);
    if (!rl.allowed) {
      return res.status(429).json({ ok: false, error: "Slow down! Too many messages sent." });
    }
    const ch = await store.getServerChannelById(req.params.channelId);
    if (!ch || ch.type !== "text") {
      return res.status(404).json({ ok: false, error: "Text channel not found." });
    }
    const srv = await store.getGameServerById(ch.serverId);
    const isMember = srv && (srv.ownerId === user.id || (await store.isGameServerMember(srv.id, user.id)));
    if (!isMember) {
      return res.status(403).json({ ok: false, error: "Join this server to send messages." });
    }
    const parsed = channelMessageSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ ok: false, error: parsed.error.issues[0]?.message ?? "Invalid message." });
    }
    const msg = await store.createServerChannelMessage(ch.id, ch.serverId, user.id, parsed.data.content);
    emitServerChannelChatEvent?.(ch.serverId, "server_channel_chat:message", msg);
    return res.status(201).json({ ok: true, message: msg });
  });

  return router;
}
