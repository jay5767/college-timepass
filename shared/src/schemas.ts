import { z } from "zod";
import { MAX_CUSTOM_AVATAR_LENGTH } from "./avatars.js";
import { ALLOWED_REACTIONS, SITE_CONFIG } from "./config.js";

export const createRoomSchema = z.object({
  nickname: z.string().min(1).max(32),
  gameId: z.string().min(1).max(64),
  avatarId: z.string().max(MAX_CUSTOM_AVATAR_LENGTH).optional(),
});

export const joinRoomSchema = z.object({
  code: z.string().min(1).max(12),
  nickname: z.string().min(1).max(32),
  avatarId: z.string().max(MAX_CUSTOM_AVATAR_LENGTH).optional(),
});

export const updateAvatarSchema = z.object({
  avatarId: z.string().min(1).max(MAX_CUSTOM_AVATAR_LENGTH),
});

export const reconnectRoomSchema = z.object({
  code: z.string().min(1).max(12),
  sessionToken: z.string().min(8).max(256),
});

export const selectGameSchema = z.object({
  gameId: z.string().min(1).max(64),
});

export const updateSettingsSchema = z.object({
  settings: z.record(z.unknown()),
});

export const toggleReadySchema = z.object({
  ready: z.boolean(),
});

export const kickPlayerSchema = z.object({
  targetPlayerId: z.string().min(1).max(128),
});

export const chatMessageSchema = z.object({
  text: z.string().trim().min(1).max(SITE_CONFIG.maxChatLength),
});

export const reactionSchema = z.object({
  emoji: z.enum(ALLOWED_REACTIONS),
});

export const gameActionSchema = z.object({
  type: z.string().min(1).max(64),
  payload: z.unknown().optional(),
});

export const clockPingSchema = z.object({
  clientSentAt: z.number().finite(),
});
