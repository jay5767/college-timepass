import crypto from "node:crypto";
import {
  SITE_CONFIG,
  generateRoomCode,
  getInitials,
  makeUniqueNickname,
  normalizeRoomCode,
  sanitizeAvatarId,
  sanitizeNickname,
  type ChatMessage,
  type GameResultSummary,
  type RoomPlayer,
  type RoomSnapshot,
} from "@ctp/shared";
import type { IRoomStore, InternalPlayer, RoomRecord } from "../store/IRoomStore.js";
import type { GameRegistry } from "./GameRegistry.js";

export interface SocketBinding {
  code: string;
  playerId: string;
}

export class RoomManager {
  private readonly socketBindings = new Map<string, SocketBinding>();

  constructor(
    private readonly store: IRoomStore,
    private readonly registry: GameRegistry
  ) {}

  getBinding(socketId: string): SocketBinding | undefined {
    return this.socketBindings.get(socketId);
  }

  getRoom(code: string): RoomRecord | undefined {
    return this.store.get(normalizeRoomCode(code));
  }

  listPublicRooms(): Array<{
    code: string;
    gameId: string;
    gameName: string;
    playerCount: number;
    maxPlayers: number;
  }> {
    const catalog = this.registry.listCatalog();
    const results: Array<{
      code: string;
      gameId: string;
      gameName: string;
      playerCount: number;
      maxPlayers: number;
    }> = [];
    for (const room of this.store.all()) {
      if (room.status !== "LOBBY") continue;
      if (room.settings.roomVisibility !== "public") continue;
      const meta = catalog.find((g) => g.id === room.selectedGameId);
      const configuredMax = Number(room.settings.maxPlayers);
      const maxPlayers =
        Number.isInteger(configuredMax) && configuredMax >= 2
          ? configuredMax
          : meta?.maxPlayers ?? SITE_CONFIG.maxPlayersPerRoom;
      results.push({
        code: room.code,
        gameId: room.selectedGameId,
        gameName: meta?.name ?? room.selectedGameId,
        playerCount: room.players.length,
        maxPlayers,
      });
    }
    return results;
  }

  private getDefaultSettings(gameId: string): Record<string, unknown> {
    const mod = this.registry.get(gameId);
    if (!mod) return {};
    return structuredClone(mod.defaultSettings);
  }

  private isKnownGameId(gameId: string): boolean {
    return this.registry.listCatalog().some((g) => g.id === gameId);
  }

  private toPublicPlayer(p: InternalPlayer): RoomPlayer {
    return {
      id: p.id,
      nickname: p.nickname,
      initials: p.initials,
      avatarId: p.avatarId ?? "initials",
      isHost: p.isHost,
      connected: p.connected,
      ready: p.ready,
      spectator: p.spectator,
      joinedAt: p.joinedAt,
      disconnectedAt: p.disconnectedAt,
    };
  }

  buildSnapshot(room: RoomRecord, playerId: string): RoomSnapshot {
    const mod = this.registry.get(room.selectedGameId);
    const gameView =
      room.status === "PLAYING" && mod && room.gameState !== null
        ? mod.viewFor(room.gameState, playerId)
        : null;

    return {
      code: room.code,
      status: room.status,
      selectedGameId: room.selectedGameId,
      settings: room.settings,
      players: room.players.map((p) => this.toPublicPlayer(p)),
      selfId: playerId,
      sessionScores: Array.from(room.sessionScores.values()).sort(
        (a, b) => b.totalPoints - a.totalPoints || b.wins - a.wins
      ),
      gameView,
      lastResult: room.lastResult,
      availableGames: this.registry.listCatalog(),
      chat: room.chat.slice(-60),
      hostTransferDeadline: room.hostTransferDeadline,
    };
  }

  createRoom(
    socketId: string,
    rawNickname: string,
    gameId: string,
    now = Date.now(),
    rawAvatarId?: string
  ): { ok: true; room: RoomRecord; player: InternalPlayer } | { ok: false; error: string } {
    const nickRes = sanitizeNickname(rawNickname);
    if (!nickRes.ok) return { ok: false, error: nickRes.error };
    if (!this.isKnownGameId(gameId)) {
      return { ok: false, error: "Unknown game selected." };
    }

    this.detachSocket(socketId, now);

    const code = generateRoomCode(this.store.codes());
    const playerId = crypto.randomUUID();
    const sessionToken = crypto.randomBytes(24).toString("hex");

    const player: InternalPlayer = {
      id: playerId,
      nickname: nickRes.nickname,
      initials: getInitials(nickRes.nickname),
      avatarId: sanitizeAvatarId(rawAvatarId),
      isHost: true,
      connected: true,
      ready: false,
      spectator: false,
      joinedAt: now,
      disconnectedAt: null,
      sessionToken,
      socketId,
    };

    const room: RoomRecord = {
      code,
      status: "LOBBY",
      selectedGameId: gameId,
      settings: this.getDefaultSettings(gameId),
      players: [player],
      sessionScores: new Map([
        [
          playerId,
          {
            playerId,
            nickname: player.nickname,
            totalPoints: 0,
            wins: 0,
          },
        ],
      ]),
      gameState: null,
      lastResult: null,
      chat: [],
      lastActivityAt: now,
      hostTransferDeadline: null,
    };

    this.store.set(code, room);
    this.socketBindings.set(socketId, { code, playerId });
    return { ok: true, room, player };
  }

  joinRoom(
    socketId: string,
    rawCode: string,
    rawNickname: string,
    now = Date.now(),
    rawAvatarId?: string
  ): { ok: true; room: RoomRecord; player: InternalPlayer } | { ok: false; error: string } {
    const code = normalizeRoomCode(rawCode);
    const room = this.store.get(code);
    if (!room) {
      return { ok: false, error: "Room not found or expired. Check the 5-character code." };
    }

    const nickRes = sanitizeNickname(rawNickname);
    if (!nickRes.ok) return { ok: false, error: nickRes.error };

    if (room.players.length >= SITE_CONFIG.maxPlayersPerRoom) {
      return { ok: false, error: `Room is full (max ${SITE_CONFIG.maxPlayersPerRoom} players).` };
    }

    const spectatorsAllowed = room.settings.allowSpectators !== false;
    if (room.status === "PLAYING" && !spectatorsAllowed) {
      return { ok: false, error: "Game already in progress and spectators are disabled." };
    }
    const configuredMax = Number(room.settings.maxPlayers);
    if (
      !spectatorsAllowed &&
      Number.isInteger(configuredMax) &&
      configuredMax >= 2 &&
      room.players.length >= configuredMax
    ) {
      return { ok: false, error: `Room is full (max ${configuredMax} players).` };
    }

    this.detachSocket(socketId, now);

    const uniqueNick = makeUniqueNickname(
      nickRes.nickname,
      room.players.map((p) => p.nickname)
    );
    const playerId = crypto.randomUUID();
    const sessionToken = crypto.randomBytes(24).toString("hex");
    const isSpectator = room.status === "PLAYING";

    const player: InternalPlayer = {
      id: playerId,
      nickname: uniqueNick,
      initials: getInitials(uniqueNick),
      avatarId: sanitizeAvatarId(rawAvatarId),
      isHost: false,
      connected: true,
      ready: false,
      spectator: isSpectator,
      joinedAt: now,
      disconnectedAt: null,
      sessionToken,
      socketId,
    };

    room.players.push(player);
    room.sessionScores.set(playerId, {
      playerId,
      nickname: player.nickname,
      totalPoints: 0,
      wins: 0,
    });
    room.lastActivityAt = now;

    this.socketBindings.set(socketId, { code, playerId });
    return { ok: true, room, player };
  }

  reconnectRoom(
    socketId: string,
    rawCode: string,
    sessionToken: string,
    now = Date.now()
  ): { ok: true; room: RoomRecord; player: InternalPlayer } | { ok: false; error: string } {
    const code = normalizeRoomCode(rawCode);
    const room = this.store.get(code);
    if (!room) {
      return { ok: false, error: "Room not found or expired." };
    }

    const player = room.players.find((p) => p.sessionToken === sessionToken);
    if (!player) {
      return { ok: false, error: "Session expired or invalid for this room." };
    }

    if (player.socketId && player.socketId !== socketId) {
      this.socketBindings.delete(player.socketId);
    }

    player.socketId = socketId;
    player.connected = true;
    player.disconnectedAt = null;
    if (player.isHost) {
      room.hostTransferDeadline = null;
    }

    if (room.status === "PLAYING" && room.gameState !== null) {
      const mod = this.registry.get(room.selectedGameId);
      if (mod?.onPlayerReconnect) {
        const res = mod.onPlayerReconnect(room.gameState, player.id, now);
        room.gameState = res.state;
        if (res.finished) {
          this.applyFinishedGame(room, res.finished);
        }
      }
    }

    room.lastActivityAt = now;
    this.socketBindings.set(socketId, { code, playerId: player.id });
    return { ok: true, room, player };
  }

  detachSocket(socketId: string, now = Date.now()): RoomRecord | null {
    const binding = this.socketBindings.get(socketId);
    if (!binding) return null;
    this.socketBindings.delete(socketId);

    const room = this.store.get(binding.code);
    if (!room) return null;

    const player = room.players.find((p) => p.id === binding.playerId);
    if (!player) return null;

    // Only mark disconnected if this socket is still the active one for the seat
    if (player.socketId === socketId) {
      player.socketId = null;
      player.connected = false;
      player.disconnectedAt = now;

      if (player.isHost) {
        room.hostTransferDeadline = now + SITE_CONFIG.hostTransferDelayMs;
      }

      if (room.status === "PLAYING" && room.gameState !== null) {
        const mod = this.registry.get(room.selectedGameId);
        if (mod?.onPlayerDisconnect) {
          const res = mod.onPlayerDisconnect(room.gameState, player.id, now);
          room.gameState = res.state;
          if (res.finished) {
            this.applyFinishedGame(room, res.finished);
          }
        }
      }
    }

    return room;
  }

  leaveRoom(socketId: string, now = Date.now()): { room: RoomRecord | null; code: string | null } {
    const binding = this.socketBindings.get(socketId);
    if (!binding) return { room: null, code: null };
    this.socketBindings.delete(socketId);

    const room = this.store.get(binding.code);
    if (!room) return { room: null, code: binding.code };

    const idx = room.players.findIndex((p) => p.id === binding.playerId);
    if (idx === -1) return { room, code: room.code };

    const [removed] = room.players.splice(idx, 1);
    room.lastActivityAt = now;

    if (room.players.length === 0) {
      this.store.delete(room.code);
      return { room: null, code: room.code };
    }

    if (removed.isHost) {
      this.transferHostNow(room);
    }

    return { room, code: room.code };
  }

  kickPlayer(
    hostSocketId: string,
    targetPlayerId: string,
    now = Date.now()
  ): { ok: true; room: RoomRecord; kickedSocketId: string | null } | { ok: false; error: string } {
    const binding = this.socketBindings.get(hostSocketId);
    if (!binding) return { ok: false, error: "Not in a room." };
    const room = this.store.get(binding.code);
    if (!room) return { ok: false, error: "Room not found." };

    const host = room.players.find((p) => p.id === binding.playerId);
    if (!host?.isHost) return { ok: false, error: "Only the host can kick players." };
    if (host.id === targetPlayerId) return { ok: false, error: "You cannot kick yourself." };

    const targetIdx = room.players.findIndex((p) => p.id === targetPlayerId);
    if (targetIdx === -1) return { ok: false, error: "Player not found." };

    const [kicked] = room.players.splice(targetIdx, 1);
    if (kicked.socketId) {
      this.socketBindings.delete(kicked.socketId);
    }
    room.lastActivityAt = now;

    return { ok: true, room, kickedSocketId: kicked.socketId };
  }

  selectGame(
    socketId: string,
    gameId: string,
    now = Date.now()
  ): { ok: true; room: RoomRecord } | { ok: false; error: string } {
    const binding = this.socketBindings.get(socketId);
    if (!binding) return { ok: false, error: "Not in a room." };
    const room = this.store.get(binding.code);
    if (!room) return { ok: false, error: "Room not found." };

    const player = room.players.find((p) => p.id === binding.playerId);
    if (!player?.isHost) return { ok: false, error: "Only the host can change the game." };
    if (room.status === "PLAYING") {
      return { ok: false, error: "Finish or leave the current game before changing games." };
    }
    if (!this.isKnownGameId(gameId)) {
      return { ok: false, error: "Unknown game." };
    }

    room.selectedGameId = gameId;
    room.settings = this.getDefaultSettings(gameId);
    room.status = "LOBBY";
    room.gameState = null;
    room.lastResult = null;
    for (const p of room.players) {
      p.spectator = false;
      p.ready = false;
    }
    room.lastActivityAt = now;
    return { ok: true, room };
  }

  updateSettings(
    socketId: string,
    settings: Record<string, unknown>,
    now = Date.now()
  ): { ok: true; room: RoomRecord } | { ok: false; error: string } {
    const binding = this.socketBindings.get(socketId);
    if (!binding) return { ok: false, error: "Not in a room." };
    const room = this.store.get(binding.code);
    if (!room) return { ok: false, error: "Room not found." };

    const player = room.players.find((p) => p.id === binding.playerId);
    if (!player?.isHost) return { ok: false, error: "Only the host can update settings." };
    if (room.status !== "LOBBY") return { ok: false, error: "Settings can only change in lobby." };

    const mod = this.registry.get(room.selectedGameId);
    if (mod) {
      const merged = { ...room.settings, ...settings };
      const parsed = mod.settingsSchema.safeParse(merged);
      if (!parsed.success) {
        return { ok: false, error: "Invalid game settings." };
      }
      room.settings = parsed.data as Record<string, unknown>;
    } else {
      room.settings = { ...room.settings, ...settings };
    }
    room.lastActivityAt = now;
    return { ok: true, room };
  }

  toggleReady(
    socketId: string,
    ready: boolean,
    now = Date.now()
  ): { ok: true; room: RoomRecord } | { ok: false; error: string } {
    const binding = this.socketBindings.get(socketId);
    if (!binding) return { ok: false, error: "Not in a room." };
    const room = this.store.get(binding.code);
    if (!room) return { ok: false, error: "Room not found." };

    const player = room.players.find((p) => p.id === binding.playerId);
    if (!player) return { ok: false, error: "Player not found." };
    player.ready = ready;
    room.lastActivityAt = now;
    return { ok: true, room };
  }

  updateAvatar(
    socketId: string,
    rawAvatarId: string,
    now = Date.now()
  ): { ok: true; room: RoomRecord } | { ok: false; error: string } {
    const binding = this.socketBindings.get(socketId);
    if (!binding) return { ok: false, error: "Not in a room." };
    const room = this.store.get(binding.code);
    if (!room) return { ok: false, error: "Room not found." };

    const player = room.players.find((p) => p.id === binding.playerId);
    if (!player) return { ok: false, error: "Player not found." };
    player.avatarId = sanitizeAvatarId(rawAvatarId);
    room.lastActivityAt = now;
    return { ok: true, room };
  }

  startGame(
    socketId: string,
    now = Date.now()
  ): { ok: true; room: RoomRecord } | { ok: false; error: string } {
    const binding = this.socketBindings.get(socketId);
    if (!binding) return { ok: false, error: "Not in a room." };
    const room = this.store.get(binding.code);
    if (!room) return { ok: false, error: "Room not found." };

    const player = room.players.find((p) => p.id === binding.playerId);
    if (!player?.isHost) return { ok: false, error: "Only the host can start the game." };

    const mod = this.registry.get(room.selectedGameId);
    if (!mod) {
      return { ok: false, error: "This game module is coming in an upcoming milestone." };
    }

    const activePlayers = room.players.filter((p) => p.connected);
    if (
      room.selectedGameId === "imposter" &&
      Array.isArray(room.settings.categories) &&
      room.settings.categories.length === 0
    ) {
      return { ok: false, error: "Select at least 1 word category." };
    }
    const configuredMax = Number(room.settings.maxPlayers);
    const effectiveMax =
      Number.isInteger(configuredMax) &&
      configuredMax >= mod.meta.minPlayers &&
      configuredMax <= mod.meta.maxPlayers
        ? configuredMax
        : mod.meta.maxPlayers;
    const spectatorsAllowed = room.settings.allowSpectators !== false;

    if (activePlayers.length < mod.meta.minPlayers) {
      return {
        ok: false,
        error: `Need at least ${mod.meta.minPlayers} connected player(s) to start.`,
      };
    }
    if (!spectatorsAllowed && activePlayers.length > effectiveMax) {
      return {
        ok: false,
        error: `Maximum ${effectiveMax} players allowed for ${mod.meta.name}.`,
      };
    }

    let activeSeatsUsed = 0;
    for (const p of room.players) {
      if (p.connected && activeSeatsUsed < effectiveMax) {
        p.spectator = false;
        activeSeatsUsed += 1;
      } else {
        p.spectator = true;
      }
      p.ready = false;
    }

    const participants = room.players
      .filter((p) => !p.spectator)
      .map((p) => this.toPublicPlayer(p));

    room.gameState = mod.initGame(participants, room.settings, now);
    room.status = "PLAYING";
    room.lastResult = null;
    room.lastActivityAt = now;
    return { ok: true, room };
  }

  handleGameAction(
    socketId: string,
    type: string,
    payload: unknown,
    now = Date.now()
  ): { ok: true; room: RoomRecord; changed: boolean } | { ok: false; error: string } {
    const binding = this.socketBindings.get(socketId);
    if (!binding) return { ok: false, error: "Not in a room." };
    const room = this.store.get(binding.code);
    if (!room) return { ok: false, error: "Room not found." };
    if (room.status !== "PLAYING" || room.gameState === null) {
      return { ok: false, error: "No active game." };
    }

    const mod = this.registry.get(room.selectedGameId);
    if (!mod) return { ok: false, error: "Game module unavailable." };

    const res = mod.handleEvent(room.gameState, binding.playerId, type, payload, now);
    if (res.error) {
      return { ok: false, error: res.error };
    }
    room.gameState = res.state;
    room.lastActivityAt = now;

    if (res.finished) {
      this.applyFinishedGame(room, res.finished);
    }

    return { ok: true, room, changed: res.changed };
  }

  playAgain(
    socketId: string,
    now = Date.now()
  ): { ok: true; room: RoomRecord } | { ok: false; error: string } {
    return this.startGame(socketId, now);
  }

  backToLobby(
    socketId: string,
    now = Date.now()
  ): { ok: true; room: RoomRecord } | { ok: false; error: string } {
    const binding = this.socketBindings.get(socketId);
    if (!binding) return { ok: false, error: "Not in a room." };
    const room = this.store.get(binding.code);
    if (!room) return { ok: false, error: "Room not found." };

    const player = room.players.find((p) => p.id === binding.playerId);
    if (!player?.isHost) return { ok: false, error: "Only the host can return to the lobby." };

    room.status = "LOBBY";
    room.gameState = null;
    room.lastResult = null;
    for (const p of room.players) {
      p.spectator = false;
      p.ready = false;
    }
    room.lastActivityAt = now;
    return { ok: true, room };
  }

  addChatMessage(
    socketId: string,
    text: string,
    now = Date.now()
  ): { ok: true; room: RoomRecord; message: ChatMessage } | { ok: false; error: string } {
    const binding = this.socketBindings.get(socketId);
    if (!binding) return { ok: false, error: "Not in a room." };
    const room = this.store.get(binding.code);
    if (!room) return { ok: false, error: "Room not found." };
    const player = room.players.find((p) => p.id === binding.playerId);
    if (!player) return { ok: false, error: "Player not found." };

    const msg: ChatMessage = {
      id: crypto.randomUUID(),
      playerId: player.id,
      nickname: player.nickname,
      text,
      timestamp: now,
    };
    room.chat.push(msg);
    if (room.chat.length > 100) {
      room.chat.splice(0, room.chat.length - 100);
    }
    room.lastActivityAt = now;
    return { ok: true, room, message: msg };
  }

  applyFinishedGame(room: RoomRecord, summary: GameResultSummary): void {
    room.status = "RESULTS";
    room.lastResult = summary;
    for (const r of summary.rankings) {
      const existing = room.sessionScores.get(r.playerId) ?? {
        playerId: r.playerId,
        nickname: r.nickname,
        totalPoints: 0,
        wins: 0,
      };
      existing.nickname = r.nickname;
      existing.totalPoints += r.score;
      if (r.isWinner) {
        existing.wins += 1;
      }
      room.sessionScores.set(r.playerId, existing);
    }
    for (const p of room.players) {
      p.spectator = false;
      p.ready = false;
    }
  }

  private transferHostNow(room: RoomRecord): boolean {
    const connected = room.players
      .filter((p) => p.connected)
      .sort((a, b) => a.joinedAt - b.joinedAt);

    if (connected.length === 0) {
      return false;
    }

    for (const p of room.players) {
      p.isHost = false;
    }
    connected[0].isHost = true;
    room.hostTransferDeadline = null;
    return true;
  }

  /** Periodic tick: processes host auto-transfers, active game ticks, and idle room TTL cleanup. */
  tick(now = Date.now()): { updatedRooms: RoomRecord[]; expiredCodes: string[] } {
    const updatedRooms: RoomRecord[] = [];

    for (const room of this.store.all()) {
      let dirty = false;

      if (room.hostTransferDeadline !== null && now >= room.hostTransferDeadline) {
        const host = room.players.find((p) => p.isHost);
        if (!host || !host.connected) {
          if (this.transferHostNow(room)) {
            dirty = true;
          } else {
            room.hostTransferDeadline = null;
          }
        } else {
          room.hostTransferDeadline = null;
        }
      }

      if (
        room.status === "PLAYING" &&
        room.gameState !== null &&
        room.selectedGameId !== "football" &&
        room.selectedGameId !== "tennis" &&
        room.selectedGameId !== "carrom" &&
        room.selectedGameId !== "tower-siege"
      ) {
        const mod = this.registry.get(room.selectedGameId);
        if (mod?.onTick) {
          const res = mod.onTick(room.gameState, now);
          if (res.changed) {
            room.gameState = res.state;
            room.lastActivityAt = now;
            dirty = true;
          }
          if (res.finished) {
            this.applyFinishedGame(room, res.finished);
            dirty = true;
          }
        }
      }

      if (dirty) {
        updatedRooms.push(room);
      }
    }

    const expiredCodes = this.store.purgeExpired(now, SITE_CONFIG.roomTtlMs);
    if (expiredCodes.length > 0) {
      const expiredSet = new Set(expiredCodes);
      for (const [sid, b] of this.socketBindings.entries()) {
        if (expiredSet.has(b.code)) {
          this.socketBindings.delete(sid);
        }
      }
    }

    return { updatedRooms, expiredCodes };
  }

  /** High-frequency tick for real-time games like Football. */
  tickGame(gameId: string, now = Date.now()): RoomRecord[] {
    const updatedRooms: RoomRecord[] = [];
    const mod = this.registry.get(gameId);
    if (!mod?.onTick) return updatedRooms;

    for (const room of this.store.all()) {
      if (
        room.status !== "PLAYING" ||
        room.gameState === null ||
        room.selectedGameId !== gameId
      ) {
        continue;
      }

      const res = mod.onTick(room.gameState, now);
      if (res.changed || res.finished) {
        room.gameState = res.state;
        room.lastActivityAt = now;
        if (res.finished) {
          this.applyFinishedGame(room, res.finished);
        }
        updatedRooms.push(room);
      }
    }

    return updatedRooms;
  }
}
