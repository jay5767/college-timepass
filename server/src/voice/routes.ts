import express, { type Request, type Response, type Router } from "express";
import { AccessToken } from "livekit-server-sdk";
import { z } from "zod";
import type { AuthConfig } from "../auth/config.js";
import { requireCsrf, resolveUserFromRequest } from "../auth/routes.js";
import type { IDataStore, UserRecord, VoiceChannelRecord } from "../db/types.js";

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

export function createVoiceRouter(opts: {
  store: IDataStore;
  getConfig: () => AuthConfig;
  presence: VoicePresenceRegistry;
  getLiveKitConfig?: () => LiveKitConfig | null;
  emitVoiceUpdated?: (channelId?: string) => void;
}): Router {
  const { store, getConfig, presence, getLiveKitConfig = readLiveKitConfigFromEnv, emitVoiceUpdated } = opts;
  const router = express.Router();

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
    return res.json({ ok: true });
  });

  router.post("/api/voice/channels/:id/token", requireCsrf, async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    const rl = await store.checkAndIncrementRateLimit(`voice_token:${user.id}`, 25, 60_000);
    if (!rl.allowed) {
      return res.status(429).json({ ok: false, error: "Too many voice connection attempts. Please wait." });
    }

    const channel = await store.getVoiceChannelById(req.params.id);
    if (!channel) return res.status(404).json({ ok: false, error: "Voice channel not found." });

    const parsed = tokenRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      return res.status(400).json({ ok: false, error: "Invalid token request." });
    }

    const allowed = await canAccessChannel(channel, user.id, parsed.data.inviteCode);
    if (!allowed) {
      return res.status(403).json({ ok: false, error: "You do not have permission to join this private channel." });
    }

    const alreadyInRoom = presence.hasUser(channel.id, user.id);
    if (!alreadyInRoom && presence.count(channel.id) >= channel.maxParticipants) {
      return res.status(409).json({ ok: false, error: "This voice channel is full." });
    }

    const lk = getLiveKitConfig();
    if (!lk) {
      return res.status(503).json({
        ok: false,
        error: "Voice service is not configured yet (LIVEKIT_URL / LIVEKIT_API_KEY / LIVEKIT_API_SECRET missing).",
      });
    }

    if (channel.visibility === "private") {
      await store.addVoiceChannelMember(channel.id, user.id, channel.ownerId === user.id ? "owner" : "member");
    }

    const roomName = `voice:${channel.id}`;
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
      channel: await summarizeChannel(channel, user.id),
    });
  });

  router.post("/api/voice/channels/:id/leave", requireCsrf, async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    if (presence.leave(req.params.id, user.id)) {
      emitVoiceUpdated?.(req.params.id);
    }
    return res.json({ ok: true });
  });

  return router;
}
