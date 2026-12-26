import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import express from "express";
import { Server, type Socket } from "socket.io";
import {
  SITE_CONFIG,
  SOCKET_EVENTS,
  chatMessageSchema,
  clockPingSchema,
  createRoomSchema,
  gameActionSchema,
  getRouteSeoMeta,
  joinRoomSchema,
  kickPlayerSchema,
  reactionSchema,
  reconnectRoomSchema,
  selectGameSchema,
  toggleReadySchema,
  updateAvatarSchema,
  updateSettingsSchema,
  type ClientToServerEvents,
  type ReactionBurst,
  type ServerToClientEvents,
} from "@ctp/shared";
import { GameRegistry } from "./core/GameRegistry.js";
import { RateLimiter } from "./core/RateLimiter.js";
import { RoomManager } from "./core/RoomManager.js";
import { REPO_ROOT, loadAboutInfo } from "./data/DataLoader.js";
import { registerAllServerGames } from "./games/index.js";
import { MemoryRoomStore } from "./store/MemoryRoomStore.js";
import type { RoomRecord } from "./store/IRoomStore.js";
import { createDataStore } from "./db/index.js";
import { createLeaderboardRouter } from "./leaderboard/routes.js";
import { getAuthConfig } from "./auth/config.js";
import { USER_COOKIE_NAME, maskIp, sha256WithSecret } from "./auth/crypto.js";
import { createAuthRouter, verifyAdminFromRequest } from "./auth/routes.js";
import { createAdminRouter } from "./admin/routes.js";
import { createFriendsRouter } from "./friends/routes.js";
import { createGroupsRouter } from "./groups/routes.js";
import { createGroupChatRouter } from "./groups/chatRoutes.js";
import { createServersRouter } from "./servers/routes.js";
import { createVoiceRouter, VoicePresenceRegistry } from "./voice/routes.js";
import { createDmRouter } from "./dm/routes.js";
import { createNotificationDispatcher, createNotificationsRouter } from "./notifications/routes.js";
import { emitAdminUpdate } from "./admin/events.js";

export function createAppServer() {
  const app = express();
  const httpServer = http.createServer(app);

  const io = new Server<ClientToServerEvents, ServerToClientEvents>(httpServer, {
    transports: ["websocket", "polling"],
    pingTimeout: 30000,
    pingInterval: 15000,
    cors: {
      origin: true,
      credentials: true,
    },
  });

  const store = new MemoryRoomStore();
  const dataStore = createDataStore();
  const storageMode = process.env.DATABASE_URL?.trim() ? "postgres" : "memory";
  void dataStore
    .init()
    .then(() => console.log(`DataStore initialized (${storageMode})`))
    .catch((err) => console.error("DataStore init error:", err));
  const retentionTimer = setInterval(() => {
    void dataStore.pruneOldLogs().catch(() => {});
  }, 12 * 3600 * 1000);

  const registry = new GameRegistry();
  registerAllServerGames(registry);
  const roomManager = new RoomManager(store, registry);
  const rateLimiter = new RateLimiter();
  const recordedMatchIds = new Set<string>();
  const socketMeta = new Map<string, { ipHash: string; ipMasked: string; userId: string | null }>();
  const playerMeta = new Map<string, { ipHash: string; ipMasked: string; userId: string | null }>();

  function getSocketRawIp(socket: Socket): string {
    const xff = socket.handshake.headers["x-forwarded-for"];
    if (typeof xff === "string" && xff.trim()) {
      return xff.split(",")[0]!.trim();
    }
    return socket.handshake.address || "0.0.0.0";
  }

  async function resolveSocketIdentity(socket: Socket): Promise<{ ipHash: string; ipMasked: string; userId: string | null }> {
    const cfg = getAuthConfig();
    const rawIp = getSocketRawIp(socket);
    const ipMasked = maskIp(rawIp);
    const ipHash = sha256WithSecret(rawIp, cfg.sessionSecret);
    let userId: string | null = null;
    const cookieHdr = socket.handshake.headers.cookie || "";
    const m = cookieHdr.match(new RegExp(`${USER_COOKIE_NAME}=([^;]+)`));
    if (m?.[1]) {
      const sess = await dataStore.getSessionByTokenHash(
        sha256WithSecret(decodeURIComponent(m[1]), cfg.sessionSecret)
      );
      if (sess) userId = sess.userId;
    }
    const meta = { ipHash, ipMasked, userId };
    socketMeta.set(socket.id, meta);
    return meta;
  }

  function kickGuestByIpHash(ipHash: string, reason: string): number {
    let kicked = 0;
    for (const room of store.all()) {
      const targets = room.players.filter((p) => playerMeta.get(p.id)?.ipHash === ipHash);
      for (const p of targets) {
        if (p.socketId) {
          const s = io.sockets.sockets.get(p.socketId);
          const left = roomManager.leaveRoom(p.socketId);
          if (s) {
            s.leave(room.code);
            s.emit(SOCKET_EVENTS.ROOM_KICKED, { reason });
          }
          if (left.room) broadcastRoom(left.room);
          kicked++;
        } else {
          const idx = room.players.findIndex((x) => x.id === p.id);
          if (idx >= 0) {
            room.players.splice(idx, 1);
            if (room.players.length === 0) store.delete(room.code);
            else broadcastRoom(room);
            kicked++;
          }
        }
      }
    }
    for (const [sid, meta] of socketMeta.entries()) {
      if (meta.ipHash === ipHash) {
        const s = io.sockets.sockets.get(sid);
        if (s) {
          s.emit(SOCKET_EVENTS.ROOM_KICKED, { reason });
        }
      }
    }
    return kicked;
  }

  function abandonRoom(code: string): boolean {
    const room = store.get(code);
    if (!room) return false;
    const playersCopy = [...room.players];
    for (const p of playersCopy) {
      if (p.socketId) {
        const s = io.sockets.sockets.get(p.socketId);
        roomManager.leaveRoom(p.socketId);
        if (s) {
          s.leave(code);
          s.emit(SOCKET_EVENTS.ROOM_KICKED, { reason: "This room was closed by an admin." });
        }
      }
    }
    store.delete(code);
    return true;
  }

  function kickPlayerFromRoom(code: string, playerId: string): boolean {
    const room = store.get(code);
    if (!room) return false;
    const p = room.players.find((x) => x.id === playerId);
    if (!p) return false;
    if (p.socketId) {
      const s = io.sockets.sockets.get(p.socketId);
      const left = roomManager.leaveRoom(p.socketId);
      if (s) {
        s.leave(code);
        s.emit(SOCKET_EVENTS.ROOM_KICKED, { reason: "You were removed from the room by an admin." });
      }
      if (left.room) broadcastRoom(left.room);
      return true;
    }
    const idx = room.players.findIndex((x) => x.id === playerId);
    if (idx >= 0) {
      room.players.splice(idx, 1);
      if (room.players.length === 0) store.delete(code);
      else broadcastRoom(room);
      return true;
    }
    return false;
  }

  function modifyRoom(
    code: string,
    patch: {
      gameId?: string;
      hostPlayerId?: string;
      statusAction?: "back_to_lobby";
      settings?: Record<string, unknown>;
    }
  ): boolean {
    const room = store.get(code);
    if (!room) return false;
    if (patch.gameId) {
      const mod = registry.get(patch.gameId);
      if (!mod) return false;
      room.selectedGameId = patch.gameId;
      room.status = "LOBBY";
      room.gameState = null;
      room.lastResult = null;
      room.settings = { ...mod.defaultSettings };
      for (const p of room.players) {
        p.spectator = false;
        p.ready = false;
      }
    }
    if (patch.hostPlayerId && room.players.some((p) => p.id === patch.hostPlayerId)) {
      for (const p of room.players) {
        p.isHost = p.id === patch.hostPlayerId;
      }
    }
    if (patch.statusAction === "back_to_lobby") {
      room.status = "LOBBY";
      room.gameState = null;
      room.lastResult = null;
      for (const p of room.players) {
        p.spectator = false;
        p.ready = false;
      }
    }
    if (patch.settings) {
      room.settings = {
        ...room.settings,
        ...patch.settings,
      };
    }
    room.lastActivityAt = Date.now();
    broadcastRoom(room);
    return true;
  }

  function getGuestOnlineRooms(): Map<string, string> {
    const map = new Map<string, string>();
    for (const room of store.all()) {
      for (const p of room.players) {
        if (!p.connected) continue;
        const meta = playerMeta.get(p.id);
        if (meta && !meta.userId) {
          map.set(meta.ipHash, room.code);
        }
      }
    }
    return map;
  }

  app.set("trust proxy", 1);
  app.use(express.json({ limit: "2mb" }));
  app.use((req, res, next) => {
    const cfg = getAuthConfig();
    if (cfg.isProd && req.headers["x-forwarded-proto"] === "http") {
      res.redirect(301, `https://${req.get("host")}${req.originalUrl}`);
      return;
    }

    res.setHeader(
      "Content-Security-Policy",
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob: https:; connect-src 'self' ws: wss: https:; object-src 'none'; base-uri 'self'; frame-ancestors 'none';"
    );
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");

    const origin = req.headers.origin;
    if (origin) {
      const allowed = cfg.allowedOrigins.length === 0 || cfg.allowedOrigins.includes(origin);
      if (allowed) {
        res.setHeader("Access-Control-Allow-Origin", origin);
        res.setHeader("Vary", "Origin");
        res.setHeader("Access-Control-Allow-Credentials", "true");
        res.setHeader("Access-Control-Allow-Methods", "GET,POST,PATCH,DELETE,OPTIONS");
        res.setHeader("Access-Control-Allow-Headers", "Content-Type,X-CSRF-Token");
      }
    }
    if (req.method === "OPTIONS") {
      res.sendStatus(204);
      return;
    }
    next();
  });

  app.use(createAuthRouter({ store: dataStore, getConfig: getAuthConfig }));
  const notifyUser = createNotificationDispatcher({
    store: dataStore,
    emitToUser: (userId, event, payload) => {
      (io.to(`user:${userId}`) as unknown as { emit: (ev: string, data: unknown) => void }).emit(
        event,
        payload
      );
    },
  });

  app.use(
    createNotificationsRouter({
      store: dataStore,
      getConfig: getAuthConfig,
      emitToUser: (userId, event, payload) => {
        (io.to(`user:${userId}`) as unknown as { emit: (ev: string, data: unknown) => void }).emit(
          event,
          payload
        );
      },
    })
  );

  app.use(
    createFriendsRouter({
      store: dataStore,
      getConfig: getAuthConfig,
      isUserOnline: (uid) => {
        for (const meta of socketMeta.values()) {
          if (meta.userId === uid) return true;
        }
        return false;
      },
      emitRoomInviteToUser: (targetUserId, payload) => {
        let sent = false;
        for (const [sid, meta] of socketMeta.entries()) {
          if (meta.userId === targetUserId) {
            const s = io.sockets.sockets.get(sid);
            if (s) {
              (s as unknown as { emit: (ev: string, data: unknown) => void }).emit(
                "friend:room_invite",
                payload
              );
              sent = true;
            }
          }
        }
        return sent;
      },
      notifyUser,
    })
  );
  app.use(
    createGroupsRouter({
      store: dataStore,
      getConfig: getAuthConfig,
      isUserOnline: (uid) => {
        for (const meta of socketMeta.values()) {
          if (meta.userId === uid) return true;
        }
        return false;
      },
      notifyUser,
    })
  );
  app.use(
    createGroupChatRouter({
      store: dataStore,
      getConfig: getAuthConfig,
      emitGroupChatEvent: (groupId, event, payload) => {
        (io.to(`group:${groupId}`) as unknown as { emit: (ev: string, data: unknown) => void }).emit(
          event,
          payload
        );
      },
    })
  );
  app.use(
    createServersRouter({
      store: dataStore,
      getConfig: getAuthConfig,
      isUserOnline: (uid) => {
        for (const meta of socketMeta.values()) {
          if (meta.userId === uid) return true;
        }
        return false;
      },
      isRoomActive: (code) => Boolean(roomManager.getRoom(code)),
      emitServersUpdated: () => {
        (io as unknown as { emit: (ev: string, data: unknown) => void }).emit("servers:updated", {
          at: Date.now(),
        });
      },
      emitServerChatEvent: (serverId, event, payload) => {
        (io.to(`server:${serverId}`) as unknown as { emit: (ev: string, data: unknown) => void }).emit(
          event,
          payload
        );
      },
      notifyUser,
    })
  );

  const voicePresence = new VoicePresenceRegistry();
  const emitVoiceUpdated = (channelId?: string) => {
    (io as unknown as { emit: (ev: string, data: unknown) => void }).emit("voice:updated", {
      channelId: channelId ?? null,
      at: Date.now(),
    });
  };
  app.use(
    createVoiceRouter({
      store: dataStore,
      getConfig: getAuthConfig,
      presence: voicePresence,
      emitVoiceUpdated,
      emitServerChannelChatEvent: (serverId, event, payload) => {
        (io.to(`server:${serverId}`) as unknown as { emit: (ev: string, data: unknown) => void }).emit(
          event,
          payload
        );
      },
      notifyUser,
    })
  );

  // Destroy abandoned standalone voice channels if empty for 10 minutes
  const voicePruneTimer = setInterval(() => {
    const cutoff = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    void dataStore
      .pruneInactiveVoiceChannels(cutoff, voicePresence.activeChannelIds())
      .then((count) => {
        if (count > 0) {
          emitVoiceUpdated();
        }
      })
      .catch(() => {});
  }, 60_000);
  voicePruneTimer.unref?.();

  app.use(
    createDmRouter({
      store: dataStore,
      getConfig: getAuthConfig,
      isUserOnline: (uid) => {
        for (const meta of socketMeta.values()) {
          if (meta.userId === uid) return true;
        }
        return false;
      },
      emitToConversation: (conversationId, event, payload) => {
        (io.to(`dm:${conversationId}`) as unknown as { emit: (ev: string, data: unknown) => void }).emit(
          event,
          payload
        );
      },
      emitToUser: (userId, event, payload) => {
        (io.to(`user:${userId}`) as unknown as { emit: (ev: string, data: unknown) => void }).emit(
          event,
          payload
        );
      },
      notifyUser,
    })
  );

  // Abandon servers after 15 minutes of unresponsiveness
  const serverPruneTimer = setInterval(() => {
    const cutoff = new Date(Date.now() - 15 * 60 * 1000).toISOString();
    void dataStore
      .pruneInactiveGameServers(cutoff)
      .then((count) => {
        if (count > 0) {
          (io as unknown as { emit: (ev: string, data: unknown) => void }).emit("servers:updated", {
            at: Date.now(),
          });
        }
      })
      .catch(() => {});
  }, 60_000);
  serverPruneTimer.unref?.();
  app.use(createLeaderboardRouter({ store: dataStore, getConfig: getAuthConfig }));
  app.use(
    createAdminRouter({
      store: dataStore,
      roomStore: store,
      getConfig: getAuthConfig,
      moderation: {
        kickGuestByIpHash,
        abandonRoom,
        kickPlayerFromRoom,
        modifyRoom,
        getGuestOnlineRooms,
      },
    })
  );

  const healthPayload = () => ({
    ok: true,
    site: SITE_CONFIG.name,
    rooms: store.all().length,
    storage: storageMode,
  });

  app.get("/health", (_req, res) => {
    res.json(healthPayload());
  });

  app.get("/api/health", (_req, res) => {
    res.json(healthPayload());
  });

  app.get("/api/rooms/public", (_req, res) => {
    res.json(roomManager.listPublicRooms());
  });

  app.get("/api/rooms/:code", (req, res) => {
    const room = roomManager.getRoom(req.params.code);
    if (!room) {
      res.status(404).json({ exists: false, reason: "not_found" });
      return;
    }
    const gameMeta = registry.listCatalog().find((g) => g.id === room.selectedGameId);
    res.json({
      exists: true,
      code: room.code,
      status: room.status,
      playerCount: room.players.length,
      maxPlayers: SITE_CONFIG.maxPlayersPerRoom,
      isFull: room.players.length >= SITE_CONFIG.maxPlayersPerRoom,
      gameName: gameMeta?.name ?? room.selectedGameId,
    });
  });

  app.get("/api/about", (_req, res) => {
    res.json(loadAboutInfo());
  });

  app.get("/api/games", (_req, res) => {
    res.json(registry.listCatalog());
  });

  const escapeHtmlAttr = (s: string) =>
    s
      .replace(/&/g, "&amp;")
      .replace(/"/g, "&quot;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");

  const escapeHtmlText = (s: string) =>
    s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

  const injectSeoHtml = (template: string, pathname: string) => {
    const meta = getRouteSeoMeta(pathname);
    const title = escapeHtmlText(meta.title);
    const desc = escapeHtmlAttr(meta.description);
    const keywords = escapeHtmlAttr(meta.keywords);
    const author = escapeHtmlAttr(meta.author);
    const canonical = escapeHtmlAttr(meta.canonical);
    const robots = escapeHtmlAttr(meta.robots);
    const googlebot = escapeHtmlAttr(meta.googlebot);
    const ogType = escapeHtmlAttr(meta.ogType);
    const ogLocale = escapeHtmlAttr(meta.ogLocale);
    const ogImage = escapeHtmlAttr(meta.ogImage);
    const ogImageAlt = escapeHtmlAttr(meta.ogImageAlt);
    const jsonLd = JSON.stringify(meta.jsonLd).replace(/</g, "\\u003c");

    return {
      meta,
      html: template
        .replace(/<title>[\s\S]*?<\/title>/, `<title>${title}</title>`)
        .replace(
          /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/,
          `<meta name="description" content="${desc}" />`
        )
        .replace(
          /<meta\s+name="keywords"\s+content="[^"]*"\s*\/?>/,
          `<meta name="keywords" content="${keywords}" />`
        )
        .replace(
          /<meta\s+name="author"\s+content="[^"]*"\s*\/?>/,
          `<meta name="author" content="${author}" />`
        )
        .replace(
          /<meta\s+name="robots"\s+content="[^"]*"\s*\/?>/,
          `<meta name="robots" content="${robots}" />`
        )
        .replace(
          /<meta\s+name="googlebot"\s+content="[^"]*"\s*\/?>/,
          `<meta name="googlebot" content="${googlebot}" />`
        )
        .replace(
          /<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/,
          `<link rel="canonical" href="${canonical}" />`
        )
        .replace(
          /<meta\s+property="og:type"\s+content="[^"]*"\s*\/?>/,
          `<meta property="og:type" content="${ogType}" />`
        )
        .replace(
          /<meta\s+property="og:locale"\s+content="[^"]*"\s*\/?>/,
          `<meta property="og:locale" content="${ogLocale}" />`
        )
        .replace(
          /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/,
          `<meta property="og:title" content="${escapeHtmlAttr(meta.title)}" />`
        )
        .replace(
          /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/,
          `<meta property="og:description" content="${desc}" />`
        )
        .replace(
          /<meta\s+property="og:url"\s+content="[^"]*"\s*\/?>/,
          `<meta property="og:url" content="${canonical}" />`
        )
        .replace(
          /<meta\s+property="og:image"\s+content="[^"]*"\s*\/?>/,
          `<meta property="og:image" content="${ogImage}" />`
        )
        .replace(
          /<meta\s+property="og:image:alt"\s+content="[^"]*"\s*\/?>/,
          `<meta property="og:image:alt" content="${ogImageAlt}" />`
        )
        .replace(
          /<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?>/,
          `<meta name="twitter:title" content="${escapeHtmlAttr(meta.title)}" />`
        )
        .replace(
          /<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?>/,
          `<meta name="twitter:description" content="${desc}" />`
        )
        .replace(
          /<meta\s+name="twitter:image"\s+content="[^"]*"\s*\/?>/,
          `<meta name="twitter:image" content="${ogImage}" />`
        )
        .replace(
          /<meta\s+name="twitter:image:alt"\s+content="[^"]*"\s*\/?>/,
          `<meta name="twitter:image:alt" content="${ogImageAlt}" />`
        )
        .replace(
          /<script\s+id="ragnarok-ld-json"\s+type="application\/ld\+json">[\s\S]*?<\/script>/,
          `<script id="ragnarok-ld-json" type="application/ld+json">${jsonLd}</script>`
        ),
    };
  };

  const clientDistDir = path.join(REPO_ROOT, "client", "dist");
  const clientIndexHtml = path.join(clientDistDir, "index.html");
  if (fs.existsSync(clientIndexHtml)) {
    const cachedTemplate = fs.readFileSync(clientIndexHtml, "utf8");
    app.get("/sitemap.xml", (_req, res, next) => {
      const f = path.join(clientDistDir, "sitemap.xml");
      if (!fs.existsSync(f)) return next();
      res.setHeader("Cache-Control", "public, max-age=3600, s-maxage=86400");
      res.type("application/xml").sendFile(f);
    });
    app.get("/robots.txt", (_req, res, next) => {
      const f = path.join(clientDistDir, "robots.txt");
      if (!fs.existsSync(f)) return next();
      res.setHeader("Cache-Control", "public, max-age=3600, s-maxage=86400");
      res.type("text/plain; charset=utf-8").sendFile(f);
    });
    app.use(express.static(clientDistDir, { redirect: false }));
    app.get("*", (req, res, next) => {
      if (req.path.startsWith("/api") || req.path.startsWith("/socket.io")) {
        return next();
      }
      const cfg = getAuthConfig();
      if (req.path === `/${cfg.adminPath}` || req.path.startsWith(`/${cfg.adminPath}/`)) {
        if (!verifyAdminFromRequest(req, cfg)) {
          res.status(404).send("Not found");
          return;
        }
        res.setHeader("X-Robots-Tag", "noindex, nofollow");
        res.sendFile(clientIndexHtml);
        return;
      }
      if (req.path.length > 1 && req.path.endsWith("/")) {
        const cleanPath = req.path.replace(/\/+$/, "") || "/";
        const qIdx = req.originalUrl.indexOf("?");
        const query = qIdx >= 0 ? req.originalUrl.slice(qIdx) : "";
        res.redirect(301, `${cleanPath}${query}`);
        return;
      }
      const { meta, html } = injectSeoHtml(cachedTemplate, req.path);
      if (meta.robots !== "index, follow") {
        res.setHeader("X-Robots-Tag", meta.robots);
      }
      const status = meta.isKnownRoute ? 200 : 404;
      res.status(status).type("html").send(html);
    });
  }

  function broadcastRoom(room: RoomRecord) {
    if (room.status === "RESULTS" && room.lastResult) {
      const matchKey = `${room.code}:${room.lastResult.gameId}:${room.lastActivityAt}`;
      if (!recordedMatchIds.has(matchKey)) {
        recordedMatchIds.add(matchKey);
        const nowIso = new Date().toISOString();
        const gameId = room.lastResult.gameId;
        const playersForMatch = room.lastResult.rankings.map((r) => {
          const meta = playerMeta.get(r.playerId);
          return {
            userId: meta?.userId ?? null,
            guestName: r.nickname,
            score: r.score,
            placement: r.rank,
            result: r.isWinner ? "win" : "loss",
            _meta: meta,
            _isWinner: r.isWinner,
          };
        });
        void (async () => {
          await dataStore.recordMatch({
            roomId: room.code,
            gameType: gameId,
            startedAt: new Date(room.lastActivityAt).toISOString(),
            endedAt: nowIso,
            players: playersForMatch.map(({ userId, guestName, score, placement, result }) => ({
              userId,
              guestName,
              score,
              placement,
              result,
            })),
          });
          for (const p of playersForMatch) {
            if (p.userId) {
              await dataStore.upsertRecord(p.userId, gameId, "best_score", p.score, "max");
              if (p._isWinner) {
                const existing = await dataStore.listUserRecords(p.userId);
                const prevWins = existing.find((x) => x.gameType === gameId && x.recordType === "wins")?.value ?? 0;
                await dataStore.upsertRecord(p.userId, gameId, "wins", prevWins + 1, "max");
              }
            } else if (p._meta) {
              await dataStore.upsertGuestActivity({
                id: p._meta.ipHash,
                guestName: p.guestName,
                ipMasked: p._meta.ipMasked,
                lastGame: gameId,
                matchResult: { score: p.score, isWinner: p._isWinner },
              });
            }
          }
          emitAdminUpdate("all");
        })();
      }
    }
    for (const player of room.players) {
      if (!player.socketId || !player.connected) continue;
      const targetSocket = io.sockets.sockets.get(player.socketId);
      if (targetSocket) {
        targetSocket.emit(SOCKET_EVENTS.ROOM_STATE, roomManager.buildSnapshot(room, player.id));
      }
    }
  }

  function checkGeneralRate(socket: Socket): boolean {
    const binding = roomManager.getBinding(socket.id);
    const key = binding ? `ev:${binding.playerId}` : `ev:${socket.id}`;
    return rateLimiter.allowWindow(key, SITE_CONFIG.eventRateLimitPerSec, 1000);
  }

  io.on("connection", (socket) => {
    void resolveSocketIdentity(socket).then((id) => {
      if (id.userId) {
        void socket.join(`user:${id.userId}`);
      }
    });

    (
      socket as unknown as {
        on: (ev: string, fn: (data: unknown, cb?: (res: unknown) => void) => void) => void;
      }
    ).on("dm:join", async (raw, cb) => {
      const conversationId = typeof (raw as { conversationId?: unknown })?.conversationId === "string"
        ? (raw as { conversationId: string }).conversationId.trim()
        : "";
      if (!conversationId) {
        cb?.({ ok: false });
        return;
      }
      const identity = await resolveSocketIdentity(socket);
      if (!identity.userId) {
        cb?.({ ok: false });
        return;
      }
      const conv = await dataStore.getDmConversationById(conversationId);
      if (!conv || (conv.userAId !== identity.userId && conv.userBId !== identity.userId)) {
        cb?.({ ok: false });
        return;
      }
      await socket.join(`dm:${conversationId}`);
      cb?.({ ok: true });
    });

    (
      socket as unknown as {
        on: (ev: string, fn: (data: unknown) => void) => void;
      }
    ).on("dm:leave", (raw) => {
      const conversationId = typeof (raw as { conversationId?: unknown })?.conversationId === "string"
        ? (raw as { conversationId: string }).conversationId.trim()
        : "";
      if (conversationId) {
        void socket.leave(`dm:${conversationId}`);
      }
    });

    (
      socket as unknown as {
        on: (ev: string, fn: (data: unknown) => void) => void;
      }
    ).on("dm:typing", async (raw) => {
      const conversationId = typeof (raw as { conversationId?: unknown })?.conversationId === "string"
        ? (raw as { conversationId: string }).conversationId.trim()
        : "";
      const isTyping = Boolean((raw as { isTyping?: unknown })?.isTyping);
      if (!conversationId) return;
      const identity = await resolveSocketIdentity(socket);
      if (!identity.userId) return;
      const conv = await dataStore.getDmConversationById(conversationId);
      if (!conv || (conv.userAId !== identity.userId && conv.userBId !== identity.userId)) return;
      (socket.to(`dm:${conversationId}`) as unknown as { emit: (ev: string, data: unknown) => void }).emit(
        "dm:typing",
        { conversationId, userId: identity.userId, isTyping }
      );
    });

    (
      socket as unknown as {
        on: (ev: string, fn: (data: unknown, cb?: (res: unknown) => void) => void) => void;
      }
    ).on("group_chat:join", async (raw, cb) => {
      const groupId = typeof (raw as { groupId?: unknown })?.groupId === "string" ? (raw as { groupId: string }).groupId.trim() : "";
      if (!groupId) {
        cb?.({ ok: false, error: "Invalid group." });
        return;
      }
      const identity = await resolveSocketIdentity(socket);
      if (!identity.userId) {
        cb?.({ ok: false, error: "Sign in required." });
        return;
      }
      const ok = await dataStore.isGroupMember(groupId, identity.userId);
      if (!ok) {
        cb?.({ ok: false, error: "Not a member of this group." });
        return;
      }
      await socket.join(`group:${groupId}`);
      cb?.({ ok: true });
    });

    (
      socket as unknown as {
        on: (ev: string, fn: (data: unknown) => void) => void;
      }
    ).on("group_chat:leave", (raw) => {
      const groupId = typeof (raw as { groupId?: unknown })?.groupId === "string" ? (raw as { groupId: string }).groupId.trim() : "";
      if (groupId) {
        void socket.leave(`group:${groupId}`);
      }
    });

    (
      socket as unknown as {
        on: (ev: string, fn: (data: unknown, cb?: (res: unknown) => void) => void) => void;
      }
    ).on("server_chat:join", async (raw, cb) => {
      const serverId = typeof (raw as { serverId?: unknown })?.serverId === "string" ? (raw as { serverId: string }).serverId.trim() : "";
      if (!serverId) {
        cb?.({ ok: false });
        return;
      }
      const identity = await resolveSocketIdentity(socket);
      if (!identity.userId) {
        cb?.({ ok: false });
        return;
      }
      const ok = await dataStore.isGameServerMember(serverId, identity.userId);
      if (!ok) {
        cb?.({ ok: false });
        return;
      }
      await socket.join(`server:${serverId}`);
      cb?.({ ok: true });
    });

    (
      socket as unknown as {
        on: (ev: string, fn: (data: unknown) => void) => void;
      }
    ).on("server_chat:leave", (raw) => {
      const serverId = typeof (raw as { serverId?: unknown })?.serverId === "string" ? (raw as { serverId: string }).serverId.trim() : "";
      if (serverId) {
        void socket.leave(`server:${serverId}`);
      }
    });

    (
      socket as unknown as {
        on: (ev: string, fn: (data: unknown, cb?: (res: unknown) => void) => void) => void;
      }
    ).on("voice:join", async (raw, cb) => {
      const channelId = typeof (raw as { channelId?: unknown })?.channelId === "string" ? (raw as { channelId: string }).channelId.trim() : "";
      if (!channelId) {
        cb?.({ ok: false });
        return;
      }
      const identity = await resolveSocketIdentity(socket);
      if (!identity.userId) {
        cb?.({ ok: false });
        return;
      }
      const isRoomVoice = channelId.startsWith("room:");
      const [user, standalone, serverCh] = await Promise.all([
        dataStore.getUserById(identity.userId),
        isRoomVoice ? Promise.resolve(null) : dataStore.getVoiceChannelById(channelId),
        isRoomVoice ? Promise.resolve(null) : dataStore.getServerChannelById(channelId),
      ]);
      if (!user || user.isDisabled || (!isRoomVoice && !standalone && !serverCh)) {
        cb?.({ ok: false });
        return;
      }
      if (standalone && standalone.visibility === "private" && standalone.ownerId !== user.id) {
        const isMember = await dataStore.isVoiceChannelMember(standalone.id, user.id);
        if (!isMember) {
          cb?.({ ok: false });
          return;
        }
      }
      if (serverCh) {
        if (serverCh.type !== "voice") {
          cb?.({ ok: false });
          return;
        }
        const srv = await dataStore.getGameServerById(serverCh.serverId);
        const isMember = srv && (srv.ownerId === user.id || (await dataStore.isGameServerMember(srv.id, user.id)));
        if (!isMember) {
          cb?.({ ok: false });
          return;
        }
      }
      voicePresence.join(channelId, user, socket.id);
      if (standalone) {
        void dataStore.touchVoiceChannelActivity(channelId).catch(() => {});
      }
      emitVoiceUpdated(channelId);
      cb?.({ ok: true });
    });

    (
      socket as unknown as {
        on: (ev: string, fn: (data: unknown) => void) => void;
      }
    ).on("voice:leave", async (raw) => {
      const channelId = typeof (raw as { channelId?: unknown })?.channelId === "string" ? (raw as { channelId: string }).channelId.trim() : "";
      if (!channelId) return;
      const identity = await resolveSocketIdentity(socket);
      if (identity.userId && voicePresence.leave(channelId, identity.userId, socket.id)) {
        void dataStore.touchVoiceChannelActivity(channelId).catch(() => {});
        emitVoiceUpdated(channelId);
      }
    });

    socket.on(SOCKET_EVENTS.CLOCK_PING, (raw, cb) => {
      const parsed = clockPingSchema.safeParse(raw);
      if (!parsed.success || typeof cb !== "function") return;
      cb({
        clientSentAt: parsed.data.clientSentAt,
        serverNow: Date.now(),
      });
    });

    socket.on(SOCKET_EVENTS.ROOM_CREATE, async (raw, cb) => {
      if (typeof cb !== "function") return;
      if (!checkGeneralRate(socket)) return cb({ ok: false, error: "Too many requests." });
      const parsed = createRoomSchema.safeParse(raw);
      if (!parsed.success) return cb({ ok: false, error: "Invalid create room payload." });

      const identity = await resolveSocketIdentity(socket);
      if (!identity.userId && (await dataStore.isGuestBanned(identity.ipHash))) {
        return cb({ ok: false, error: "You have been banned from playing." });
      }

      const res = roomManager.createRoom(
        socket.id,
        parsed.data.nickname,
        parsed.data.gameId,
        Date.now(),
        parsed.data.avatarId
      );
      if (!res.ok) return cb({ ok: false, error: res.error });

      playerMeta.set(res.player.id, identity);
      socket.join(res.room.code);
      void (async () => {
        await dataStore.recordJoinEvent({
          userId: identity.userId,
          guestName: res.player.nickname,
          roomCode: res.room.code,
          gameType: res.room.selectedGameId,
          ipMasked: identity.ipMasked,
        });
        if (!identity.userId) {
          await dataStore.upsertGuestActivity({
            id: identity.ipHash,
            guestName: res.player.nickname,
            ipMasked: identity.ipMasked,
            lastGame: res.room.selectedGameId,
          });
        }
        emitAdminUpdate("all");
      })();
      const snapshot = roomManager.buildSnapshot(res.room, res.player.id);
      cb({
        ok: true,
        code: res.room.code,
        sessionToken: res.player.sessionToken,
        playerId: res.player.id,
        snapshot,
      });
    });

    socket.on(SOCKET_EVENTS.ROOM_JOIN, async (raw, cb) => {
      if (typeof cb !== "function") return;
      if (!checkGeneralRate(socket)) return cb({ ok: false, error: "Too many requests." });
      const parsed = joinRoomSchema.safeParse(raw);
      if (!parsed.success) return cb({ ok: false, error: "Invalid join payload." });

      const identity = await resolveSocketIdentity(socket);
      if (!identity.userId && (await dataStore.isGuestBanned(identity.ipHash))) {
        return cb({ ok: false, error: "You have been banned from playing." });
      }

      const res = roomManager.joinRoom(
        socket.id,
        parsed.data.code,
        parsed.data.nickname,
        Date.now(),
        parsed.data.avatarId
      );
      if (!res.ok) return cb({ ok: false, error: res.error });

      playerMeta.set(res.player.id, identity);
      socket.join(res.room.code);
      void (async () => {
        await dataStore.recordJoinEvent({
          userId: identity.userId,
          guestName: res.player.nickname,
          roomCode: res.room.code,
          gameType: res.room.selectedGameId,
          ipMasked: identity.ipMasked,
        });
        if (!identity.userId) {
          await dataStore.upsertGuestActivity({
            id: identity.ipHash,
            guestName: res.player.nickname,
            ipMasked: identity.ipMasked,
            lastGame: res.room.selectedGameId,
          });
        }
        emitAdminUpdate("all");
      })();
      const snapshot = roomManager.buildSnapshot(res.room, res.player.id);
      cb({
        ok: true,
        code: res.room.code,
        sessionToken: res.player.sessionToken,
        playerId: res.player.id,
        snapshot,
      });
      broadcastRoom(res.room);
    });

    socket.on(SOCKET_EVENTS.ROOM_RECONNECT, async (raw, cb) => {
      if (typeof cb !== "function") return;
      const parsed = reconnectRoomSchema.safeParse(raw);
      if (!parsed.success) return cb({ ok: false, error: "Invalid reconnect payload." });

      const identity = await resolveSocketIdentity(socket);
      if (!identity.userId && (await dataStore.isGuestBanned(identity.ipHash))) {
        return cb({ ok: false, error: "You have been banned from playing." });
      }

      const res = roomManager.reconnectRoom(
        socket.id,
        parsed.data.code,
        parsed.data.sessionToken
      );
      if (!res.ok) return cb({ ok: false, error: res.error });

      playerMeta.set(res.player.id, identity);
      socket.join(res.room.code);
      void (async () => {
        await dataStore.recordJoinEvent({
          userId: identity.userId,
          guestName: res.player.nickname,
          roomCode: res.room.code,
          gameType: res.room.selectedGameId,
          ipMasked: identity.ipMasked,
        });
        if (!identity.userId) {
          await dataStore.upsertGuestActivity({
            id: identity.ipHash,
            guestName: res.player.nickname,
            ipMasked: identity.ipMasked,
            lastGame: res.room.selectedGameId,
          });
        }
        emitAdminUpdate("all");
      })();
      const snapshot = roomManager.buildSnapshot(res.room, res.player.id);
      cb({
        ok: true,
        code: res.room.code,
        sessionToken: res.player.sessionToken,
        playerId: res.player.id,
        snapshot,
      });
      broadcastRoom(res.room);
    });

    socket.on(SOCKET_EVENTS.ROOM_LEAVE, (cb) => {
      const { room, code } = roomManager.leaveRoom(socket.id);
      if (code) socket.leave(code);
      if (room) broadcastRoom(room);
      emitAdminUpdate("rooms");
      if (typeof cb === "function") cb({ ok: true });
    });

    socket.on(SOCKET_EVENTS.ROOM_SELECT_GAME, (raw, cb) => {
      if (!checkGeneralRate(socket)) {
        if (typeof cb === "function") cb({ ok: false, error: "Rate limited." });
        return;
      }
      const parsed = selectGameSchema.safeParse(raw);
      if (!parsed.success) {
        if (typeof cb === "function") cb({ ok: false, error: "Invalid game selection." });
        return;
      }
      const res = roomManager.selectGame(socket.id, parsed.data.gameId);
      if (!res.ok) {
        if (typeof cb === "function") cb({ ok: false, error: res.error });
        return;
      }
      broadcastRoom(res.room);
      if (typeof cb === "function") cb({ ok: true });
    });

    socket.on(SOCKET_EVENTS.ROOM_UPDATE_SETTINGS, (raw, cb) => {
      if (!checkGeneralRate(socket)) {
        if (typeof cb === "function") cb({ ok: false, error: "Rate limited." });
        return;
      }
      const parsed = updateSettingsSchema.safeParse(raw);
      if (!parsed.success) {
        if (typeof cb === "function") cb({ ok: false, error: "Invalid settings payload." });
        return;
      }
      const res = roomManager.updateSettings(socket.id, parsed.data.settings);
      if (!res.ok) {
        if (typeof cb === "function") cb({ ok: false, error: res.error });
        return;
      }
      broadcastRoom(res.room);
      if (typeof cb === "function") cb({ ok: true });
    });

    socket.on(SOCKET_EVENTS.ROOM_UPDATE_AVATAR, (raw, cb) => {
      if (!checkGeneralRate(socket)) {
        if (typeof cb === "function") cb({ ok: false, error: "Rate limited." });
        return;
      }
      const parsed = updateAvatarSchema.safeParse(raw);
      if (!parsed.success) {
        if (typeof cb === "function") cb({ ok: false, error: "Invalid avatar payload." });
        return;
      }
      const res = roomManager.updateAvatar(socket.id, parsed.data.avatarId);
      if (!res.ok) {
        if (typeof cb === "function") cb({ ok: false, error: res.error });
        return;
      }
      broadcastRoom(res.room);
      if (typeof cb === "function") cb({ ok: true });
    });

    socket.on(SOCKET_EVENTS.ROOM_TOGGLE_READY, (raw, cb) => {
      if (!checkGeneralRate(socket)) {
        if (typeof cb === "function") cb({ ok: false, error: "Rate limited." });
        return;
      }
      const parsed = toggleReadySchema.safeParse(raw);
      if (!parsed.success) {
        if (typeof cb === "function") cb({ ok: false, error: "Invalid ready payload." });
        return;
      }
      const res = roomManager.toggleReady(socket.id, parsed.data.ready);
      if (!res.ok) {
        if (typeof cb === "function") cb({ ok: false, error: res.error });
        return;
      }
      broadcastRoom(res.room);
      if (typeof cb === "function") cb({ ok: true });
    });

    socket.on(SOCKET_EVENTS.ROOM_KICK, (raw, cb) => {
      if (!checkGeneralRate(socket)) {
        if (typeof cb === "function") cb({ ok: false, error: "Rate limited." });
        return;
      }
      const parsed = kickPlayerSchema.safeParse(raw);
      if (!parsed.success) {
        if (typeof cb === "function") cb({ ok: false, error: "Invalid kick payload." });
        return;
      }
      const res = roomManager.kickPlayer(socket.id, parsed.data.targetPlayerId);
      if (!res.ok) {
        if (typeof cb === "function") cb({ ok: false, error: res.error });
        return;
      }
      if (res.kickedSocketId) {
        const kickedSocket = io.sockets.sockets.get(res.kickedSocketId);
        if (kickedSocket) {
          kickedSocket.leave(res.room.code);
          kickedSocket.emit(SOCKET_EVENTS.ROOM_KICKED, {
            reason: "You were removed from the room by the host.",
          });
        }
      }
      broadcastRoom(res.room);
      if (typeof cb === "function") cb({ ok: true });
    });

    socket.on(SOCKET_EVENTS.ROOM_START_GAME, (cb) => {
      if (!checkGeneralRate(socket)) {
        if (typeof cb === "function") cb({ ok: false, error: "Rate limited." });
        return;
      }
      const res = roomManager.startGame(socket.id);
      if (!res.ok) {
        if (typeof cb === "function") cb({ ok: false, error: res.error });
        return;
      }
      broadcastRoom(res.room);
      if (typeof cb === "function") cb({ ok: true });
    });

    socket.on(SOCKET_EVENTS.ROOM_PLAY_AGAIN, (cb) => {
      if (!checkGeneralRate(socket)) {
        if (typeof cb === "function") cb({ ok: false, error: "Rate limited." });
        return;
      }
      const res = roomManager.playAgain(socket.id);
      if (!res.ok) {
        if (typeof cb === "function") cb({ ok: false, error: res.error });
        return;
      }
      broadcastRoom(res.room);
      if (typeof cb === "function") cb({ ok: true });
    });

    socket.on(SOCKET_EVENTS.ROOM_BACK_TO_LOBBY, (cb) => {
      if (!checkGeneralRate(socket)) {
        if (typeof cb === "function") cb({ ok: false, error: "Rate limited." });
        return;
      }
      const res = roomManager.backToLobby(socket.id);
      if (!res.ok) {
        if (typeof cb === "function") cb({ ok: false, error: res.error });
        return;
      }
      broadcastRoom(res.room);
      if (typeof cb === "function") cb({ ok: true });
    });

    socket.on(SOCKET_EVENTS.CHAT_SEND, (raw, cb) => {
      const binding = roomManager.getBinding(socket.id);
      if (!binding) {
        if (typeof cb === "function") cb({ ok: false, error: "Not in a room." });
        return;
      }
      if (!rateLimiter.allowWindow(`chat:${binding.playerId}`, 3, 2500)) {
        if (typeof cb === "function") {
          cb({ ok: false, error: "Slow down — sending messages too fast." });
        }
        return;
      }
      const parsed = chatMessageSchema.safeParse(raw);
      if (!parsed.success) {
        if (typeof cb === "function") {
          cb({ ok: false, error: `Message must be 1-${SITE_CONFIG.maxChatLength} characters.` });
        }
        return;
      }
      const res = roomManager.addChatMessage(socket.id, parsed.data.text);
      if (!res.ok) {
        if (typeof cb === "function") cb({ ok: false, error: res.error });
        return;
      }
      for (const p of res.room.players) {
        if (!p.socketId || !p.connected) continue;
        const targetSocket = io.sockets.sockets.get(p.socketId);
        if (targetSocket) {
          targetSocket.emit(SOCKET_EVENTS.CHAT_MESSAGE, res.message);
        }
      }
      if (typeof cb === "function") cb({ ok: true });
    });

    socket.on(SOCKET_EVENTS.REACTION_SEND, (raw) => {
      const binding = roomManager.getBinding(socket.id);
      if (!binding) return;
      if (!rateLimiter.allowWindow(`react:${binding.playerId}`, 5, 2000)) return;
      const parsed = reactionSchema.safeParse(raw);
      if (!parsed.success) return;
      const room = roomManager.getRoom(binding.code);
      const player = room?.players.find((p) => p.id === binding.playerId);
      if (!room || !player) return;

      const burst: ReactionBurst = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        playerId: player.id,
        nickname: player.nickname,
        emoji: parsed.data.emoji,
        timestamp: Date.now(),
      };
      for (const p of room.players) {
        if (!p.socketId || !p.connected) continue;
        const targetSocket = io.sockets.sockets.get(p.socketId);
        if (targetSocket) {
          targetSocket.emit(SOCKET_EVENTS.REACTION_BURST, burst);
        }
      }
    });

    socket.on(SOCKET_EVENTS.GAME_ACTION, (raw, cb) => {
      if (!checkGeneralRate(socket)) {
        if (typeof cb === "function") cb({ ok: false, error: "Too fast!" });
        return;
      }
      const parsed = gameActionSchema.safeParse(raw);
      if (!parsed.success) {
        if (typeof cb === "function") cb({ ok: false, error: "Invalid action." });
        return;
      }
      const res = roomManager.handleGameAction(
        socket.id,
        parsed.data.type,
        parsed.data.payload
      );
      if (!res.ok) {
        if (typeof cb === "function") cb({ ok: false, error: res.error });
        return;
      }
      if (res.changed) {
        broadcastRoom(res.room);
      }
      if (typeof cb === "function") cb({ ok: true });
    });

    socket.on("disconnect", () => {
      socketMeta.delete(socket.id);
      const affectedVoice = voicePresence.leaveAllForSocket(socket.id);
      for (const cid of affectedVoice) {
        void dataStore.touchVoiceChannelActivity(cid).catch(() => {});
        emitVoiceUpdated(cid);
      }
      const room = roomManager.detachSocket(socket.id);
      if (room) {
        broadcastRoom(room);
      }
      emitAdminUpdate("rooms");
    });
  });

  const tickTimer = setInterval(() => {
    const { updatedRooms } = roomManager.tick(Date.now());
    for (const room of updatedRooms) {
      broadcastRoom(room);
    }
  }, 250);

  const footballTickTimer = setInterval(() => {
    const now = Date.now();
    for (const room of roomManager.tickGame("football", now)) {
      broadcastRoom(room);
    }
    for (const room of roomManager.tickGame("tennis", now)) {
      broadcastRoom(room);
    }
    for (const room of roomManager.tickGame("carrom", now)) {
      broadcastRoom(room);
    }
  }, 40);

  return {
    app,
    httpServer,
    io,
    store,
    dataStore,
    registry,
    roomManager,
    close: () => {
      clearInterval(tickTimer);
      clearInterval(footballTickTimer);
      clearInterval(retentionTimer);
      io.close();
      httpServer.close();
    },
  };
}

const isEntrypoint =
  process.argv[1] &&
  (process.argv[1].endsWith("index.ts") || process.argv[1].endsWith("index.js"));

if (isEntrypoint) {
  const port = Number(process.env.PORT || 3001);
  const host = process.env.HOST || "0.0.0.0";
  const { httpServer } = createAppServer();
  httpServer.listen(port, host, () => {
    console.log(`${SITE_CONFIG.name} server listening on http://localhost:${port}`);
    const nets = os.networkInterfaces();
    for (const iface of Object.values(nets)) {
      if (!iface) continue;
      for (const addr of iface) {
        if (addr.family === "IPv4" && !addr.internal) {
          console.log(`Share with people on your Wi-Fi: http://${addr.address}:${port}`);
        }
      }
    }
  });
}
