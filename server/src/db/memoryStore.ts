import { randomBytes, randomInt, randomUUID } from "node:crypto";
import type {
  AdminAuditRecord,
  AdminDashboardStats,
  AppDownloadRecord,
  BlockedUserViewRecord,
  DmConversationRecord,
  DmConversationViewRecord,
  DmMessageViewRecord,
  FeedbackRecord,
  FeedbackStatus,
  FriendProfileRecord,
  FriendRequestRecord,
  FriendRequestViewRecord,
  GameServerMemberViewRecord,
  GameServerRecord,
  GroupInvitationRecord,
  GroupInvitationViewRecord,
  GroupJoinRequestRecord,
  GroupJoinRequestViewRecord,
  GroupMemberViewRecord,
  GroupMessageReactionSummary,
  GroupMessageViewRecord,
  GroupRecord,
  GroupRole,
  GroupVisibility,
  GuestRecord,
  IDataStore,
  JoinEventRecord,
  LeaderboardEntry,
  LeaderboardPeriod,
  LeaderboardResult,
  LoginCodeRecord,
  LoginEventRecord,
  MatchRecord,
  NotificationCategory,
  NotificationPreferencesRecord,
  NotificationRecord,
  PublicPlayerGameStat,
  PublicPlayerProfile,
  ServerVisibility,
  ServerMessageViewRecord,
  ServerChannelMessageViewRecord,
  ServerChannelRecord,
  ServerChannelType,
  SessionRecord,
  UserRecord,
  UserRecordStat,
  VoiceChannelRecord,
  VoiceChannelVisibility,
} from "./types.js";

const NINETY_DAYS_MS = 90 * 24 * 60 * 60 * 1000;

export class MemoryDataStore implements IDataStore {
  private users = new Map<string, UserRecord>();
  private sessions = new Map<string, SessionRecord>();
  private loginCodes = new Map<string, LoginCodeRecord>();
  private loginEvents: LoginEventRecord[] = [];
  private rateLimits = new Map<string, { count: number; windowStart: number }>();
  private matches: MatchRecord[] = [];
  private records = new Map<string, UserRecordStat>();
  private joinEvents: JoinEventRecord[] = [];
  private feedback = new Map<string, FeedbackRecord>();
  private adminAudit: AdminAuditRecord[] = [];
  private appDownloads: AppDownloadRecord[] = [];
  private guests = new Map<string, GuestRecord>();
  private friendships = new Map<string, { userId: string; friendId: string; createdAt: string }>();
  private friendRequests = new Map<string, FriendRequestRecord>();
  private groups = new Map<string, GroupRecord>();
  private groupMembers = new Map<string, { groupId: string; userId: string; role: GroupRole; joinedAt: string }>();
  private groupInvitations = new Map<string, GroupInvitationRecord>();
  private groupJoinRequests = new Map<string, GroupJoinRequestRecord>();
  private groupMessages = new Map<
    string,
    {
      id: string;
      groupId: string;
      senderId: string;
      content: string;
      replyToId: string | null;
      editedAt: string | null;
      deletedAt: string | null;
      createdAt: string;
    }
  >();
  private groupMessageReactions = new Map<string, Set<string>>(); // messageId -> Set<"userId::emoji">
  private gameServers = new Map<string, GameServerRecord>();
  private gameServerMembers = new Map<string, { serverId: string; userId: string; role: GroupRole; joinedAt: string }>();
  private gameServerMessages: Array<{
    id: string;
    serverId: string;
    senderId: string;
    content: string;
    createdAt: string;
  }> = [];
  private voiceChannels = new Map<string, VoiceChannelRecord>();
  private voiceChannelMembers = new Map<string, { channelId: string; userId: string; role: GroupRole; joinedAt: string }>();
  private serverChannels = new Map<string, ServerChannelRecord>();
  private serverChannelMessages: Array<{
    id: string;
    channelId: string;
    serverId: string;
    senderId: string;
    content: string;
    createdAt: string;
  }> = [];
  private userBlocks = new Map<string, string>(); // "blocker::blocked" -> createdAt
  private dmConversations = new Map<string, DmConversationRecord>();
  private dmMessages = new Map<
    string,
    {
      id: string;
      conversationId: string;
      senderId: string;
      content: string;
      imageData: string | null;
      replyToId: string | null;
      editedAt: string | null;
      deletedAt: string | null;
      createdAt: string;
    }
  >();
  private dmMessageReactions = new Map<string, Set<string>>();
  private dmReports: Array<{
    id: string;
    reporterId: string;
    reportedUserId: string;
    conversationId: string | null;
    messageId: string | null;
    reason: string;
    createdAt: string;
  }> = [];
  private notifications = new Map<string, NotificationRecord>();
  private notificationPrefs = new Map<string, NotificationPreferencesRecord>();

  async init(): Promise<void> {}

  async pruneOldLogs(): Promise<void> {
    // Permanent storage mode: logs are retained until explicitly deleted.
  }

  async checkAndIncrementRateLimit(
    key: string,
    limit: number,
    windowMs: number,
    nowMs = Date.now()
  ): Promise<{ allowed: boolean; count: number }> {
    const cur = this.rateLimits.get(key);
    if (!cur || nowMs - cur.windowStart >= windowMs) {
      this.rateLimits.set(key, { count: 1, windowStart: nowMs });
      return { allowed: true, count: 1 };
    }
    if (cur.count >= limit) {
      return { allowed: false, count: cur.count };
    }
    cur.count += 1;
    return { allowed: true, count: cur.count };
  }

  async getUserById(id: string): Promise<UserRecord | null> {
    return this.users.get(id) ?? null;
  }

  async getUserByEmail(email: string): Promise<UserRecord | null> {
    const lower = email.toLowerCase();
    for (const u of this.users.values()) {
      if (u.email === lower) return u;
    }
    return null;
  }

  async getUserByGoogleSub(sub: string): Promise<UserRecord | null> {
    for (const u of this.users.values()) {
      if (u.googleSub === sub) return u;
    }
    return null;
  }

  async getUserByGithubId(githubId: string): Promise<UserRecord | null> {
    for (const u of this.users.values()) {
      if (u.githubId === githubId) return u;
    }
    return null;
  }

  private allocatePlayerId(): string {
    for (let i = 0; i < 50; i++) {
      const candidate = String(randomInt(10_000_000, 100_000_000));
      let used = false;
      for (const u of this.users.values()) {
        if (u.playerId === candidate) {
          used = true;
          break;
        }
      }
      if (!used) return candidate;
    }
    return String(randomInt(10_000_000, 100_000_000));
  }

  async createUser(input: {
    email: string | null;
    displayName: string;
    avatarKey?: string;
    googleSub?: string | null;
    githubId?: string | null;
  }): Promise<UserRecord> {
    const now = new Date().toISOString();
    const user: UserRecord = {
      id: randomUUID(),
      playerId: this.allocatePlayerId(),
      email: input.email ? input.email.toLowerCase() : null,
      displayName: input.displayName,
      avatarKey: input.avatarKey ?? "pixel-1",
      googleSub: input.googleSub ?? null,
      githubId: input.githubId ?? null,
      isDisabled: false,
      createdAt: now,
      lastSeenAt: now,
    };
    this.users.set(user.id, user);
    return user;
  }

  async updateUser(
    id: string,
    patch: Partial<Pick<UserRecord, "email" | "displayName" | "avatarKey" | "googleSub" | "githubId" | "isDisabled" | "lastSeenAt">>
  ): Promise<UserRecord | null> {
    const u = this.users.get(id);
    if (!u) return null;
    Object.assign(u, patch);
    return u;
  }

  async deleteUserAccount(id: string): Promise<void> {
    this.users.delete(id);
    for (const [sid, s] of this.sessions.entries()) {
      if (s.userId === id) this.sessions.delete(sid);
    }
    for (const m of this.matches) {
      m.players = m.players.filter((p) => p.userId !== id);
    }
    for (const k of this.records.keys()) {
      if (k.startsWith(`${id}:`)) this.records.delete(k);
    }
    this.joinEvents = this.joinEvents.filter((j) => j.userId !== id);
    for (const fb of this.feedback.values()) {
      if (fb.userId === id) {
        fb.userId = null;
        fb.contactEmail = null;
      }
    }
  }

  async createSession(userId: string, tokenHash: string, expiresAt: string): Promise<SessionRecord> {
    const s: SessionRecord = {
      id: randomUUID(),
      userId,
      tokenHash,
      expiresAt,
      createdAt: new Date().toISOString(),
    };
    this.sessions.set(s.id, s);
    return s;
  }

  async getSessionByTokenHash(tokenHash: string): Promise<SessionRecord | null> {
    const now = Date.now();
    for (const s of this.sessions.values()) {
      if (s.tokenHash === tokenHash) {
        if (Date.parse(s.expiresAt) <= now) {
          this.sessions.delete(s.id);
          return null;
        }
        return s;
      }
    }
    return null;
  }

  async deleteSessionByTokenHash(tokenHash: string): Promise<void> {
    for (const [id, s] of this.sessions.entries()) {
      if (s.tokenHash === tokenHash) this.sessions.delete(id);
    }
  }

  async deleteAllUserSessions(userId: string): Promise<void> {
    for (const [id, s] of this.sessions.entries()) {
      if (s.userId === userId) this.sessions.delete(id);
    }
  }

  async createLoginCode(email: string, codeHash: string, expiresAt: string): Promise<LoginCodeRecord> {
    const rec: LoginCodeRecord = {
      id: randomUUID(),
      email: email.toLowerCase(),
      codeHash,
      expiresAt,
      attempts: 0,
      usedAt: null,
    };
    this.loginCodes.set(rec.id, rec);
    return rec;
  }

  async getLatestActiveLoginCode(email: string): Promise<LoginCodeRecord | null> {
    const lower = email.toLowerCase();
    const list = Array.from(this.loginCodes.values())
      .filter((c) => c.email === lower && c.usedAt === null)
      .reverse();
    return list[0] ?? null;
  }

  async incrementLoginCodeAttempts(id: string): Promise<number> {
    const rec = this.loginCodes.get(id);
    if (!rec) return 0;
    rec.attempts += 1;
    return rec.attempts;
  }

  async markLoginCodeUsed(id: string): Promise<void> {
    const rec = this.loginCodes.get(id);
    if (rec) rec.usedAt = new Date().toISOString();
  }

  async recordLoginEvent(ev: Omit<LoginEventRecord, "id" | "createdAt">): Promise<LoginEventRecord> {
    const rec: LoginEventRecord = {
      id: randomUUID(),
      ...ev,
      createdAt: new Date().toISOString(),
    };
    this.loginEvents.unshift(rec);
    return rec;
  }

  async listLoginEvents(filters?: { method?: string; result?: string; date?: string }): Promise<LoginEventRecord[]> {
    return this.loginEvents.filter((e) => {
      if (filters?.method && e.method !== filters.method) return false;
      if (filters?.result && e.result !== filters.result) return false;
      if (filters?.date && !e.createdAt.startsWith(filters.date)) return false;
      return true;
    });
  }

  async recordJoinEvent(ev: Omit<JoinEventRecord, "id" | "joinedAt">): Promise<JoinEventRecord> {
    const rec: JoinEventRecord = {
      id: randomUUID(),
      ...ev,
      joinedAt: new Date().toISOString(),
    };
    this.joinEvents.unshift(rec);
    return rec;
  }

  async listRecentJoinEvents(limit = 200): Promise<JoinEventRecord[]> {
    return this.joinEvents.slice(0, limit);
  }

  async recordMatch(input: {
    roomId: string | null;
    gameType: string;
    startedAt: string;
    endedAt: string;
    players: Array<{ userId: string | null; guestName: string; score: number; placement: number; result: string }>;
  }): Promise<MatchRecord> {
    const matchId = randomUUID();
    const rec: MatchRecord = {
      id: matchId,
      roomId: input.roomId,
      gameType: input.gameType,
      startedAt: input.startedAt,
      endedAt: input.endedAt,
      players: input.players.map((p) => ({
        id: randomUUID(),
        matchId,
        ...p,
      })),
    };
    this.matches.unshift(rec);
    return rec;
  }

  async listMatches(userId?: string): Promise<MatchRecord[]> {
    if (!userId) return this.matches;
    return this.matches.filter((m) => m.players.some((p) => p.userId === userId));
  }

  async deleteUserMatchEntry(userId: string, matchId: string): Promise<boolean> {
    const m = this.matches.find((x) => x.id === matchId);
    if (!m) return false;
    const before = m.players.length;
    m.players = m.players.filter((p) => p.userId !== userId);
    return m.players.length < before;
  }

  async upsertRecord(userId: string, gameType: string, recordType: string, value: number, mode: "max" | "min"): Promise<void> {
    const key = `${userId}:${gameType}:${recordType}`;
    const cur = this.records.get(key);
    if (!cur || (mode === "max" ? value > cur.value : value < cur.value)) {
      this.records.set(key, {
        userId,
        gameType,
        recordType,
        value,
        achievedAt: new Date().toISOString(),
      });
    }
  }

  async listUserRecords(userId: string): Promise<UserRecordStat[]> {
    return Array.from(this.records.values()).filter((r) => r.userId === userId);
  }

  async createFeedback(input: Omit<FeedbackRecord, "id" | "status" | "createdAt">): Promise<FeedbackRecord> {
    const rec: FeedbackRecord = {
      id: randomUUID(),
      ...input,
      status: "new",
      createdAt: new Date().toISOString(),
    };
    this.feedback.set(rec.id, rec);
    return rec;
  }

  async listFeedback(filters?: { status?: string; category?: string }): Promise<FeedbackRecord[]> {
    return Array.from(this.feedback.values())
      .filter((f) => {
        if (filters?.status && f.status !== filters.status) return false;
        if (filters?.category && f.category !== filters.category) return false;
        return true;
      })
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  }

  async getFeedbackById(id: string): Promise<FeedbackRecord | null> {
    return this.feedback.get(id) ?? null;
  }

  async updateFeedbackStatus(id: string, status: FeedbackStatus): Promise<FeedbackRecord | null> {
    const fb = this.feedback.get(id);
    if (!fb) return null;
    fb.status = status;
    return fb;
  }

  async deleteFeedback(id: string): Promise<boolean> {
    return this.feedback.delete(id);
  }

  async listUsers(search?: string): Promise<Array<UserRecord & { matchesPlayed: number }>> {
    const q = search?.trim().toLowerCase() ?? "";
    const out: Array<UserRecord & { matchesPlayed: number }> = [];
    for (const u of this.users.values()) {
      if (q && !u.displayName.toLowerCase().includes(q)) continue;
      const matchesPlayed = this.matches.filter((m) => m.players.some((p) => p.userId === u.id)).length;
      out.push({ ...u, matchesPlayed });
    }
    return out.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  }

  async recordAdminAudit(action: string, target: string, adminIpMasked: string): Promise<AdminAuditRecord> {
    const rec: AdminAuditRecord = {
      id: randomUUID(),
      action,
      target,
      adminIpMasked,
      createdAt: new Date().toISOString(),
    };
    this.adminAudit.unshift(rec);
    return rec;
  }

  async listAdminAudit(): Promise<AdminAuditRecord[]> {
    return this.adminAudit;
  }

  async getDashboardStats(nowMs = Date.now()): Promise<AdminDashboardStats> {
    const todayPrefix = new Date(nowMs).toISOString().slice(0, 10);
    const dayAgo = nowMs - 24 * 60 * 60 * 1000;
    const totalUsers = this.users.size;
    let newUsersToday = 0;
    for (const u of this.users.values()) {
      if (u.createdAt.startsWith(todayPrefix)) newUsersToday++;
    }
    const joins24h = this.joinEvents.filter((j) => Date.parse(j.joinedAt) >= dayAgo).length;
    let feedbackWaiting = 0;
    for (const f of this.feedback.values()) {
      if (f.status === "new") feedbackWaiting++;
    }
    const loginFailures24h = this.loginEvents.filter(
      (e) => (e.result === "failed" || e.result === "blocked") && Date.parse(e.createdAt) >= dayAgo
    ).length;
    const downloads24h = this.appDownloads.filter((d) => Date.parse(d.createdAt) >= dayAgo).length;
    return { totalUsers, newUsersToday, joins24h, feedbackWaiting, loginFailures24h, downloads24h };
  }

  async recordAppDownload(input: Omit<AppDownloadRecord, "id" | "createdAt">): Promise<AppDownloadRecord> {
    const rec: AppDownloadRecord = {
      id: randomUUID(),
      userId: input.userId,
      displayName: input.displayName,
      platform: input.platform,
      deviceInfo: input.deviceInfo,
      ipMasked: input.ipMasked,
      createdAt: new Date().toISOString(),
    };
    this.appDownloads.unshift(rec);
    if (this.appDownloads.length > 500) this.appDownloads.length = 500;
    return rec;
  }

  async listAppDownloads(filters?: { platform?: string }): Promise<AppDownloadRecord[]> {
    return filters?.platform
      ? this.appDownloads.filter((d) => d.platform === filters.platform)
      : this.appDownloads;
  }

  async upsertGuestActivity(input: {
    id: string;
    guestName: string;
    ipMasked: string;
    lastGame?: string;
    matchResult?: { score: number; isWinner: boolean };
  }): Promise<GuestRecord> {
    const now = new Date().toISOString();
    const existing = this.guests.get(input.id);
    if (!existing) {
      const created: GuestRecord = {
        id: input.id,
        guestName: input.guestName,
        ipMasked: input.ipMasked,
        matchesPlayed: input.matchResult ? 1 : 0,
        wins: input.matchResult?.isWinner ? 1 : 0,
        losses: input.matchResult && !input.matchResult.isWinner ? 1 : 0,
        bestScore: input.matchResult ? input.matchResult.score : 0,
        lastGame: input.lastGame ?? "",
        isBanned: false,
        banReason: "",
        firstSeenAt: now,
        lastSeenAt: now,
      };
      this.guests.set(input.id, created);
      return created;
    }
    existing.guestName = input.guestName || existing.guestName;
    existing.ipMasked = input.ipMasked || existing.ipMasked;
    if (input.lastGame) existing.lastGame = input.lastGame;
    if (input.matchResult) {
      existing.matchesPlayed += 1;
      if (input.matchResult.isWinner) existing.wins += 1;
      else existing.losses += 1;
      if (input.matchResult.score > existing.bestScore) existing.bestScore = input.matchResult.score;
    }
    existing.lastSeenAt = now;
    return existing;
  }

  async getGuestById(id: string): Promise<GuestRecord | null> {
    return this.guests.get(id) ?? null;
  }

  async isGuestBanned(id: string): Promise<boolean> {
    return Boolean(this.guests.get(id)?.isBanned);
  }

  async listGuests(search?: string): Promise<GuestRecord[]> {
    const q = search?.trim().toLowerCase();
    const out: GuestRecord[] = [];
    for (const g of this.guests.values()) {
      if (q && !g.guestName.toLowerCase().includes(q) && !g.ipMasked.toLowerCase().includes(q)) continue;
      out.push(g);
    }
    return out.sort((a, b) => (a.lastSeenAt < b.lastSeenAt ? 1 : -1));
  }

  async setGuestBan(id: string, isBanned: boolean, banReason = ""): Promise<GuestRecord | null> {
    const g = this.guests.get(id);
    if (!g) return null;
    g.isBanned = isBanned;
    g.banReason = isBanned ? banReason : "";
    return g;
  }

  async deleteGuest(id: string): Promise<boolean> {
    return this.guests.delete(id);
  }

  async getUserByPlayerId(playerId: string): Promise<UserRecord | null> {
    const clean = playerId.trim().replace(/^(#|id:)/i, "").trim();
    if (!/^\d{6,12}$/.test(clean)) return null;
    for (const u of this.users.values()) {
      if (!u.isDisabled && u.playerId === clean) return u;
    }
    return null;
  }

  async findUserByExactUsername(username: string): Promise<UserRecord | null> {
    const target = username.trim().toLowerCase();
    if (!target) return null;
    for (const u of this.users.values()) {
      if (!u.isDisabled && u.displayName.toLowerCase() === target) {
        return u;
      }
    }
    return null;
  }

  async findUsersByQuery(query: string): Promise<UserRecord[]> {
    const trimmed = query.trim();
    if (!trimmed) return [];
    const strippedId = trimmed.replace(/^(#|id:)/i, "").trim();
    if (/^\d{6,12}$/.test(strippedId)) {
      const byId = await this.getUserByPlayerId(strippedId);
      if (byId) return [byId];
    }
    const target = trimmed.toLowerCase();
    const matches: UserRecord[] = [];
    for (const u of this.users.values()) {
      if (!u.isDisabled && u.displayName.toLowerCase() === target) {
        matches.push(u);
      }
    }
    return matches.slice(0, 20);
  }

  private friendshipKey(userA: string, userB: string): string {
    return `${userA}::${userB}`;
  }

  async areFriends(userA: string, userB: string): Promise<boolean> {
    return this.friendships.has(this.friendshipKey(userA, userB));
  }

  async listFriends(userId: string): Promise<FriendProfileRecord[]> {
    const out: FriendProfileRecord[] = [];
    for (const f of this.friendships.values()) {
      if (f.userId !== userId) continue;
      const u = this.users.get(f.friendId);
      if (!u || u.isDisabled) continue;
      out.push({
        userId: u.id,
        playerId: u.playerId,
        displayName: u.displayName,
        avatarKey: u.avatarKey,
        lastSeenAt: u.lastSeenAt,
        friendsSince: f.createdAt,
      });
    }
    return out.sort((a, b) => a.displayName.localeCompare(b.displayName));
  }

  async removeFriendship(userA: string, userB: string): Promise<boolean> {
    const a = this.friendships.delete(this.friendshipKey(userA, userB));
    const b = this.friendships.delete(this.friendshipKey(userB, userA));
    return a || b;
  }

  async getPendingFriendRequestBetween(userA: string, userB: string): Promise<FriendRequestRecord | null> {
    for (const r of this.friendRequests.values()) {
      if (r.status !== "pending") continue;
      if (
        (r.senderId === userA && r.receiverId === userB) ||
        (r.senderId === userB && r.receiverId === userA)
      ) {
        return r;
      }
    }
    return null;
  }

  async createFriendRequest(senderId: string, receiverId: string): Promise<FriendRequestRecord> {
    const now = new Date().toISOString();
    const rec: FriendRequestRecord = {
      id: randomUUID(),
      senderId,
      receiverId,
      status: "pending",
      createdAt: now,
      updatedAt: now,
    };
    this.friendRequests.set(rec.id, rec);
    return rec;
  }

  async listIncomingFriendRequests(userId: string): Promise<FriendRequestViewRecord[]> {
    const out: FriendRequestViewRecord[] = [];
    for (const r of this.friendRequests.values()) {
      if (r.receiverId !== userId || r.status !== "pending") continue;
      const u = this.users.get(r.senderId);
      if (!u || u.isDisabled) continue;
      out.push({
        id: r.id,
        userId: u.id,
        playerId: u.playerId,
        displayName: u.displayName,
        avatarKey: u.avatarKey,
        lastSeenAt: u.lastSeenAt,
        createdAt: r.createdAt,
      });
    }
    return out.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  }

  async listOutgoingFriendRequests(userId: string): Promise<FriendRequestViewRecord[]> {
    const out: FriendRequestViewRecord[] = [];
    for (const r of this.friendRequests.values()) {
      if (r.senderId !== userId || r.status !== "pending") continue;
      const u = this.users.get(r.receiverId);
      if (!u || u.isDisabled) continue;
      out.push({
        id: r.id,
        userId: u.id,
        playerId: u.playerId,
        displayName: u.displayName,
        avatarKey: u.avatarKey,
        lastSeenAt: u.lastSeenAt,
        createdAt: r.createdAt,
      });
    }
    return out.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  }

  async getFriendRequestById(id: string): Promise<FriendRequestRecord | null> {
    return this.friendRequests.get(id) ?? null;
  }

  async acceptFriendRequest(id: string, receiverId: string): Promise<boolean> {
    const req = this.friendRequests.get(id);
    if (!req || req.receiverId !== receiverId || req.status !== "pending") return false;
    const now = new Date().toISOString();
    req.status = "accepted";
    req.updatedAt = now;
    this.friendships.set(this.friendshipKey(req.senderId, req.receiverId), {
      userId: req.senderId,
      friendId: req.receiverId,
      createdAt: now,
    });
    this.friendships.set(this.friendshipKey(req.receiverId, req.senderId), {
      userId: req.receiverId,
      friendId: req.senderId,
      createdAt: now,
    });
    return true;
  }

  async declineFriendRequest(id: string, receiverId: string): Promise<boolean> {
    const req = this.friendRequests.get(id);
    if (!req || req.receiverId !== receiverId || req.status !== "pending") return false;
    req.status = "declined";
    req.updatedAt = new Date().toISOString();
    return true;
  }

  async cancelFriendRequest(id: string, senderId: string): Promise<boolean> {
    const req = this.friendRequests.get(id);
    if (!req || req.senderId !== senderId || req.status !== "pending") return false;
    req.status = "cancelled";
    req.updatedAt = new Date().toISOString();
    return true;
  }

  private groupMemberKey(groupId: string, userId: string): string {
    return `${groupId}::${userId}`;
  }

  async createGroup(input: {
    name: string;
    description: string;
    iconKey: string;
    visibility: GroupVisibility;
    ownerId: string;
  }): Promise<GroupRecord> {
    const now = new Date().toISOString();
    const group: GroupRecord = {
      id: randomUUID(),
      name: input.name,
      description: input.description,
      iconKey: input.iconKey,
      visibility: input.visibility,
      ownerId: input.ownerId,
      inviteCode: randomBytes(6).toString("hex"),
      createdAt: now,
      updatedAt: now,
    };
    this.groups.set(group.id, group);
    this.groupMembers.set(this.groupMemberKey(group.id, input.ownerId), {
      groupId: group.id,
      userId: input.ownerId,
      role: "owner",
      joinedAt: now,
    });
    return group;
  }

  async getGroupById(groupId: string): Promise<GroupRecord | null> {
    return this.groups.get(groupId) ?? null;
  }

  async getGroupByInviteCode(inviteCode: string): Promise<GroupRecord | null> {
    const target = inviteCode.trim();
    for (const g of this.groups.values()) {
      if (g.inviteCode === target) return g;
    }
    return null;
  }

  async updateGroup(
    groupId: string,
    patch: Partial<Pick<GroupRecord, "name" | "description" | "iconKey" | "visibility">>
  ): Promise<GroupRecord | null> {
    const g = this.groups.get(groupId);
    if (!g) return null;
    Object.assign(g, patch, { updatedAt: new Date().toISOString() });
    return g;
  }

  async deleteGroup(groupId: string): Promise<boolean> {
    const deleted = this.groups.delete(groupId);
    if (!deleted) return false;
    for (const [k, m] of this.groupMembers.entries()) {
      if (m.groupId === groupId) this.groupMembers.delete(k);
    }
    for (const [k, inv] of this.groupInvitations.entries()) {
      if (inv.groupId === groupId) this.groupInvitations.delete(k);
    }
    for (const [k, req] of this.groupJoinRequests.entries()) {
      if (req.groupId === groupId) this.groupJoinRequests.delete(k);
    }
    return true;
  }

  async listGroupsForUser(userId: string): Promise<GroupRecord[]> {
    const ids = new Set<string>();
    for (const m of this.groupMembers.values()) {
      if (m.userId === userId) ids.add(m.groupId);
    }
    return Array.from(ids)
      .map((id) => this.groups.get(id))
      .filter((g): g is GroupRecord => Boolean(g))
      .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
  }

  async listDiscoverableGroups(search?: string): Promise<GroupRecord[]> {
    const q = search?.trim().toLowerCase() ?? "";
    const list: GroupRecord[] = [];
    for (const g of this.groups.values()) {
      if (q ? g.name.toLowerCase().includes(q) : g.visibility === "public") {
        list.push(g);
      }
    }
    return list.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)).slice(0, 50);
  }

  async listGroupMembers(groupId: string): Promise<GroupMemberViewRecord[]> {
    const out: GroupMemberViewRecord[] = [];
    for (const m of this.groupMembers.values()) {
      if (m.groupId !== groupId) continue;
      const u = this.users.get(m.userId);
      if (!u || u.isDisabled) continue;
      out.push({
        userId: u.id,
        playerId: u.playerId,
        displayName: u.displayName,
        avatarKey: u.avatarKey,
        role: m.role,
        lastSeenAt: u.lastSeenAt,
        joinedAt: m.joinedAt,
      });
    }
    return out.sort((a, b) => {
      if (a.role !== b.role) return a.role === "owner" ? -1 : 1;
      return a.displayName.localeCompare(b.displayName);
    });
  }

  async isGroupMember(groupId: string, userId: string): Promise<boolean> {
    return this.groupMembers.has(this.groupMemberKey(groupId, userId));
  }

  async addGroupMember(groupId: string, userId: string, role: GroupRole = "member"): Promise<boolean> {
    const key = this.groupMemberKey(groupId, userId);
    if (this.groupMembers.has(key)) return false;
    this.groupMembers.set(key, { groupId, userId, role, joinedAt: new Date().toISOString() });
    return true;
  }

  async removeGroupMember(groupId: string, userId: string): Promise<boolean> {
    return this.groupMembers.delete(this.groupMemberKey(groupId, userId));
  }

  async getPendingGroupInvitation(groupId: string, receiverId: string): Promise<GroupInvitationRecord | null> {
    for (const inv of this.groupInvitations.values()) {
      if (inv.groupId === groupId && inv.receiverId === receiverId && inv.status === "pending") return inv;
    }
    return null;
  }

  async getGroupInvitationById(id: string): Promise<GroupInvitationRecord | null> {
    return this.groupInvitations.get(id) ?? null;
  }

  async createGroupInvitation(groupId: string, senderId: string, receiverId: string): Promise<GroupInvitationRecord> {
    const now = new Date().toISOString();
    const rec: GroupInvitationRecord = {
      id: randomUUID(),
      groupId,
      senderId,
      receiverId,
      status: "pending",
      createdAt: now,
      updatedAt: now,
    };
    this.groupInvitations.set(rec.id, rec);
    return rec;
  }

  private toGroupInvitationView(inv: GroupInvitationRecord): GroupInvitationViewRecord | null {
    const g = this.groups.get(inv.groupId);
    const s = this.users.get(inv.senderId);
    const r = this.users.get(inv.receiverId);
    if (!g || !s || !r || s.isDisabled || r.isDisabled) return null;
    return {
      id: inv.id,
      groupId: g.id,
      groupName: g.name,
      groupIconKey: g.iconKey,
      groupVisibility: g.visibility,
      senderUserId: s.id,
      senderDisplayName: s.displayName,
      receiverUserId: r.id,
      receiverPlayerId: r.playerId,
      receiverDisplayName: r.displayName,
      receiverAvatarKey: r.avatarKey,
      createdAt: inv.createdAt,
    };
  }

  async listIncomingGroupInvitations(userId: string): Promise<GroupInvitationViewRecord[]> {
    const out: GroupInvitationViewRecord[] = [];
    for (const inv of this.groupInvitations.values()) {
      if (inv.receiverId !== userId || inv.status !== "pending") continue;
      const view = this.toGroupInvitationView(inv);
      if (view) out.push(view);
    }
    return out.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  }

  async listGroupPendingInvitations(groupId: string): Promise<GroupInvitationViewRecord[]> {
    const out: GroupInvitationViewRecord[] = [];
    for (const inv of this.groupInvitations.values()) {
      if (inv.groupId !== groupId || inv.status !== "pending") continue;
      const view = this.toGroupInvitationView(inv);
      if (view) out.push(view);
    }
    return out.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  }

  async acceptGroupInvitation(id: string, receiverId: string): Promise<boolean> {
    const inv = this.groupInvitations.get(id);
    if (!inv || inv.receiverId !== receiverId || inv.status !== "pending") return false;
    const now = new Date().toISOString();
    inv.status = "accepted";
    inv.updatedAt = now;
    await this.addGroupMember(inv.groupId, receiverId, "member");
    return true;
  }

  async declineGroupInvitation(id: string, receiverId: string): Promise<boolean> {
    const inv = this.groupInvitations.get(id);
    if (!inv || inv.receiverId !== receiverId || inv.status !== "pending") return false;
    inv.status = "declined";
    inv.updatedAt = new Date().toISOString();
    return true;
  }

  async cancelGroupInvitation(id: string, groupId: string): Promise<boolean> {
    const inv = this.groupInvitations.get(id);
    if (!inv || inv.groupId !== groupId || inv.status !== "pending") return false;
    inv.status = "cancelled";
    inv.updatedAt = new Date().toISOString();
    return true;
  }

  async getPendingGroupJoinRequest(groupId: string, userId: string): Promise<GroupJoinRequestRecord | null> {
    for (const req of this.groupJoinRequests.values()) {
      if (req.groupId === groupId && req.userId === userId && req.status === "pending") return req;
    }
    return null;
  }

  async getGroupJoinRequestById(id: string): Promise<GroupJoinRequestRecord | null> {
    return this.groupJoinRequests.get(id) ?? null;
  }

  async createGroupJoinRequest(groupId: string, userId: string): Promise<GroupJoinRequestRecord> {
    const now = new Date().toISOString();
    const rec: GroupJoinRequestRecord = {
      id: randomUUID(),
      groupId,
      userId,
      status: "pending",
      createdAt: now,
      updatedAt: now,
    };
    this.groupJoinRequests.set(rec.id, rec);
    return rec;
  }

  async listGroupJoinRequests(groupId: string): Promise<GroupJoinRequestViewRecord[]> {
    const out: GroupJoinRequestViewRecord[] = [];
    for (const req of this.groupJoinRequests.values()) {
      if (req.groupId !== groupId || req.status !== "pending") continue;
      const u = this.users.get(req.userId);
      if (!u || u.isDisabled) continue;
      out.push({
        id: req.id,
        groupId: req.groupId,
        userId: u.id,
        playerId: u.playerId,
        displayName: u.displayName,
        avatarKey: u.avatarKey,
        lastSeenAt: u.lastSeenAt,
        createdAt: req.createdAt,
      });
    }
    return out.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  }

  async listUserPendingGroupJoinRequestIds(userId: string): Promise<string[]> {
    const ids: string[] = [];
    for (const req of this.groupJoinRequests.values()) {
      if (req.userId === userId && req.status === "pending") ids.push(req.groupId);
    }
    return ids;
  }

  async acceptGroupJoinRequest(id: string, groupId: string): Promise<boolean> {
    const req = this.groupJoinRequests.get(id);
    if (!req || req.groupId !== groupId || req.status !== "pending") return false;
    req.status = "accepted";
    req.updatedAt = new Date().toISOString();
    await this.addGroupMember(groupId, req.userId, "member");
    return true;
  }

  async declineGroupJoinRequest(id: string, groupId: string): Promise<boolean> {
    const req = this.groupJoinRequests.get(id);
    if (!req || req.groupId !== groupId || req.status !== "pending") return false;
    req.status = "declined";
    req.updatedAt = new Date().toISOString();
    return true;
  }

  private buildReactionSummaries(messageId: string, viewerId: string): GroupMessageReactionSummary[] {
    const set = this.groupMessageReactions.get(messageId);
    if (!set || set.size === 0) return [];
    const counts = new Map<string, { count: number; reactedByMe: boolean }>();
    for (const entry of set) {
      const idx = entry.indexOf("::");
      const uid = entry.slice(0, idx);
      const emoji = entry.slice(idx + 2);
      const cur = counts.get(emoji) ?? { count: 0, reactedByMe: false };
      cur.count += 1;
      if (uid === viewerId) cur.reactedByMe = true;
      counts.set(emoji, cur);
    }
    return Array.from(counts.entries()).map(([emoji, v]) => ({
      emoji,
      count: v.count,
      reactedByMe: v.reactedByMe,
    }));
  }

  private toGroupMessageView(
    m: {
      id: string;
      groupId: string;
      senderId: string;
      content: string;
      replyToId: string | null;
      editedAt: string | null;
      deletedAt: string | null;
      createdAt: string;
    },
    viewerId: string
  ): GroupMessageViewRecord | null {
    const u = this.users.get(m.senderId);
    if (!u) return null;
    const mem = this.groupMembers.get(this.groupMemberKey(m.groupId, m.senderId));
    const replyMsg = m.replyToId ? this.groupMessages.get(m.replyToId) : null;
    const replyUser = replyMsg ? this.users.get(replyMsg.senderId) : null;
    return {
      id: m.id,
      groupId: m.groupId,
      senderId: m.senderId,
      senderPlayerId: u.playerId,
      senderDisplayName: u.displayName,
      senderAvatarKey: u.avatarKey,
      senderRole: mem?.role ?? "member",
      content: m.content,
      replyTo: replyMsg
        ? {
            id: replyMsg.id,
            senderId: replyMsg.senderId,
            senderDisplayName: replyUser?.displayName ?? "Player",
            content: replyMsg.deletedAt ? "Message deleted" : replyMsg.content,
            deleted: Boolean(replyMsg.deletedAt),
          }
        : null,
      reactions: this.buildReactionSummaries(m.id, viewerId),
      editedAt: m.editedAt,
      deletedAt: m.deletedAt,
      createdAt: m.createdAt,
    };
  }

  async listGroupMessages(opts: {
    groupId: string;
    viewerId: string;
    limit?: number;
    before?: string;
  }): Promise<{ messages: GroupMessageViewRecord[]; hasMore: boolean }> {
    const limit = Math.min(Math.max(opts.limit ?? 40, 1), 100);
    const all = Array.from(this.groupMessages.values())
      .filter((m) => m.groupId === opts.groupId && !m.deletedAt && (!opts.before || m.createdAt < opts.before))
      .sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0));
    const hasMore = all.length > limit;
    const slice = hasMore ? all.slice(all.length - limit) : all;
    return {
      messages: slice
        .map((m) => this.toGroupMessageView(m, opts.viewerId))
        .filter((v): v is GroupMessageViewRecord => Boolean(v)),
      hasMore,
    };
  }

  async getGroupMessageById(messageId: string, viewerId: string): Promise<GroupMessageViewRecord | null> {
    const m = this.groupMessages.get(messageId);
    if (!m || m.deletedAt) return null;
    return this.toGroupMessageView(m, viewerId);
  }

  async createGroupMessage(input: {
    groupId: string;
    senderId: string;
    content: string;
    replyToId?: string | null;
  }): Promise<GroupMessageViewRecord> {
    const rec = {
      id: randomUUID(),
      groupId: input.groupId,
      senderId: input.senderId,
      content: input.content,
      replyToId: input.replyToId ?? null,
      editedAt: null,
      deletedAt: null,
      createdAt: new Date().toISOString(),
    };
    this.groupMessages.set(rec.id, rec);
    return this.toGroupMessageView(rec, input.senderId)!;
  }

  async editGroupMessage(
    messageId: string,
    senderId: string,
    content: string
  ): Promise<GroupMessageViewRecord | null> {
    const m = this.groupMessages.get(messageId);
    if (!m || m.senderId !== senderId || m.deletedAt) return null;
    m.content = content;
    m.editedAt = new Date().toISOString();
    return this.toGroupMessageView(m, senderId);
  }

  async deleteGroupMessage(messageId: string, actorId: string, isOwner: boolean): Promise<boolean> {
    const m = this.groupMessages.get(messageId);
    if (!m || m.deletedAt) return false;
    if (!isOwner && m.senderId !== actorId) return false;
    m.deletedAt = new Date().toISOString();
    return true;
  }

  async toggleGroupMessageReaction(
    messageId: string,
    userId: string,
    emoji: string
  ): Promise<GroupMessageReactionSummary[] | null> {
    const m = this.groupMessages.get(messageId);
    if (!m || m.deletedAt) return null;
    const set = this.groupMessageReactions.get(messageId) ?? new Set<string>();
    const key = `${userId}::${emoji}`;
    if (set.has(key)) set.delete(key);
    else set.add(key);
    this.groupMessageReactions.set(messageId, set);
    return this.buildReactionSummaries(messageId, userId);
  }

  private serverMemberKey(serverId: string, userId: string): string {
    return `${serverId}::${userId}`;
  }

  async createGameServer(input: {
    name: string;
    description: string;
    gameId: string;
    iconKey: string;
    visibility: ServerVisibility;
    maxPlayers: number;
    region: string;
    passwordHash: string | null;
    ownerId: string;
  }): Promise<GameServerRecord> {
    const now = new Date().toISOString();
    const rec: GameServerRecord = {
      id: randomUUID(),
      name: input.name,
      description: input.description,
      gameId: input.gameId,
      iconKey: input.iconKey,
      visibility: input.visibility,
      maxPlayers: input.maxPlayers,
      region: input.region,
      passwordHash: input.passwordHash,
      inviteCode: randomBytes(6).toString("hex"),
      activeRoomCode: null,
      ownerId: input.ownerId,
      createdAt: now,
      updatedAt: now,
    };
    this.gameServers.set(rec.id, rec);
    this.gameServerMembers.set(this.serverMemberKey(rec.id, input.ownerId), {
      serverId: rec.id,
      userId: input.ownerId,
      role: "owner",
      joinedAt: now,
    });
    return rec;
  }

  async getGameServerById(serverId: string): Promise<GameServerRecord | null> {
    return this.gameServers.get(serverId) ?? null;
  }

  async updateGameServer(
    serverId: string,
    patch: Partial<
      Pick<GameServerRecord, "name" | "description" | "gameId" | "iconKey" | "visibility" | "maxPlayers" | "region" | "passwordHash" | "activeRoomCode">
    >
  ): Promise<GameServerRecord | null> {
    const s = this.gameServers.get(serverId);
    if (!s) return null;
    Object.assign(s, patch, { updatedAt: new Date().toISOString() });
    return s;
  }

  async deleteGameServer(serverId: string): Promise<boolean> {
    const deleted = this.gameServers.delete(serverId);
    if (!deleted) return false;
    for (const [k, m] of this.gameServerMembers.entries()) {
      if (m.serverId === serverId) this.gameServerMembers.delete(k);
    }
    return true;
  }

  async listAllGameServers(): Promise<GameServerRecord[]> {
    return Array.from(this.gameServers.values()).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
  }

  async listGameServersForUser(userId: string): Promise<GameServerRecord[]> {
    const ids = new Set<string>();
    for (const m of this.gameServerMembers.values()) {
      if (m.userId === userId) ids.add(m.serverId);
    }
    return Array.from(ids)
      .map((id) => this.gameServers.get(id))
      .filter((s): s is GameServerRecord => Boolean(s))
      .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
  }

  async listGameServerMembers(serverId: string): Promise<GameServerMemberViewRecord[]> {
    const out: GameServerMemberViewRecord[] = [];
    for (const m of this.gameServerMembers.values()) {
      if (m.serverId !== serverId) continue;
      const u = this.users.get(m.userId);
      if (!u || u.isDisabled) continue;
      out.push({
        userId: u.id,
        playerId: u.playerId,
        displayName: u.displayName,
        avatarKey: u.avatarKey,
        role: m.role,
        lastSeenAt: u.lastSeenAt,
        joinedAt: m.joinedAt,
      });
    }
    return out.sort((a, b) => {
      if (a.role !== b.role) return a.role === "owner" ? -1 : 1;
      return a.displayName.localeCompare(b.displayName);
    });
  }

  async isGameServerMember(serverId: string, userId: string): Promise<boolean> {
    return this.gameServerMembers.has(this.serverMemberKey(serverId, userId));
  }

  async addGameServerMember(serverId: string, userId: string, role: GroupRole = "member"): Promise<boolean> {
    const key = this.serverMemberKey(serverId, userId);
    if (this.gameServerMembers.has(key)) return false;
    this.gameServerMembers.set(key, { serverId, userId, role, joinedAt: new Date().toISOString() });
    return true;
  }

  async removeGameServerMember(serverId: string, userId: string): Promise<boolean> {
    return this.gameServerMembers.delete(this.serverMemberKey(serverId, userId));
  }

  async touchGameServerActivity(serverId: string): Promise<void> {
    const s = this.gameServers.get(serverId);
    if (s) s.updatedAt = new Date().toISOString();
  }

  async pruneInactiveGameServers(cutoffIso: string): Promise<number> {
    let count = 0;
    for (const [id, s] of this.gameServers.entries()) {
      if (s.updatedAt < cutoffIso) {
        await this.deleteGameServer(id);
        this.gameServerMessages = this.gameServerMessages.filter((m) => m.serverId !== id);
        count += 1;
      }
    }
    return count;
  }

  async listGameServerMessages(serverId: string, limit = 50): Promise<ServerMessageViewRecord[]> {
    const lim = Math.min(Math.max(limit, 1), 100);
    return this.gameServerMessages
      .filter((m) => m.serverId === serverId)
      .slice(-lim)
      .map((m) => {
        const u = this.users.get(m.senderId);
        const mem = this.gameServerMembers.get(this.serverMemberKey(serverId, m.senderId));
        return {
          id: m.id,
          serverId: m.serverId,
          senderId: m.senderId,
          senderDisplayName: u?.displayName ?? "Player",
          senderAvatarKey: u?.avatarKey ?? "pixel-1",
          senderRole: mem?.role ?? "member",
          content: m.content,
          createdAt: m.createdAt,
        };
      });
  }

  async createGameServerMessage(
    serverId: string,
    senderId: string,
    content: string
  ): Promise<ServerMessageViewRecord> {
    const rec = {
      id: randomUUID(),
      serverId,
      senderId,
      content,
      createdAt: new Date().toISOString(),
    };
    this.gameServerMessages.push(rec);
    await this.touchGameServerActivity(serverId);
    const u = this.users.get(senderId);
    const mem = this.gameServerMembers.get(this.serverMemberKey(serverId, senderId));
    return {
      id: rec.id,
      serverId: rec.serverId,
      senderId: rec.senderId,
      senderDisplayName: u?.displayName ?? "Player",
      senderAvatarKey: u?.avatarKey ?? "pixel-1",
      senderRole: mem?.role ?? "member",
      content: rec.content,
      createdAt: rec.createdAt,
    };
  }

  private voiceMemberKey(channelId: string, userId: string): string {
    return `${channelId}::${userId}`;
  }

  async createVoiceChannel(input: {
    name: string;
    description: string;
    iconKey: string;
    visibility: VoiceChannelVisibility;
    maxParticipants: number;
    ownerId: string;
  }): Promise<VoiceChannelRecord> {
    const now = new Date().toISOString();
    const channel: VoiceChannelRecord = {
      id: randomUUID(),
      name: input.name,
      description: input.description,
      iconKey: input.iconKey,
      visibility: input.visibility,
      maxParticipants: input.maxParticipants,
      inviteCode: randomBytes(6).toString("hex"),
      ownerId: input.ownerId,
      createdAt: now,
      updatedAt: now,
    };
    this.voiceChannels.set(channel.id, channel);
    this.voiceChannelMembers.set(this.voiceMemberKey(channel.id, input.ownerId), {
      channelId: channel.id,
      userId: input.ownerId,
      role: "owner",
      joinedAt: now,
    });
    return channel;
  }

  async getVoiceChannelById(channelId: string): Promise<VoiceChannelRecord | null> {
    return this.voiceChannels.get(channelId) ?? null;
  }

  async getVoiceChannelByInviteCode(inviteCode: string): Promise<VoiceChannelRecord | null> {
    const target = inviteCode.trim();
    for (const c of this.voiceChannels.values()) {
      if (c.inviteCode === target) return c;
    }
    return null;
  }

  async updateVoiceChannel(
    channelId: string,
    patch: Partial<Pick<VoiceChannelRecord, "name" | "description" | "iconKey" | "visibility" | "maxParticipants">>
  ): Promise<VoiceChannelRecord | null> {
    const c = this.voiceChannels.get(channelId);
    if (!c) return null;
    Object.assign(c, patch, { updatedAt: new Date().toISOString() });
    return c;
  }

  async deleteVoiceChannel(channelId: string): Promise<boolean> {
    const deleted = this.voiceChannels.delete(channelId);
    if (!deleted) return false;
    for (const [k, m] of this.voiceChannelMembers.entries()) {
      if (m.channelId === channelId) this.voiceChannelMembers.delete(k);
    }
    return true;
  }

  async listAllVoiceChannels(): Promise<VoiceChannelRecord[]> {
    return Array.from(this.voiceChannels.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async listVoiceChannelsForUser(userId: string): Promise<VoiceChannelRecord[]> {
    const ids = new Set<string>();
    for (const m of this.voiceChannelMembers.values()) {
      if (m.userId === userId) ids.add(m.channelId);
    }
    return Array.from(this.voiceChannels.values())
      .filter((c) => ids.has(c.id))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async isVoiceChannelMember(channelId: string, userId: string): Promise<boolean> {
    return this.voiceChannelMembers.has(this.voiceMemberKey(channelId, userId));
  }

  async addVoiceChannelMember(channelId: string, userId: string, role: GroupRole = "member"): Promise<boolean> {
    const key = this.voiceMemberKey(channelId, userId);
    if (this.voiceChannelMembers.has(key)) return false;
    this.voiceChannelMembers.set(key, { channelId, userId, role, joinedAt: new Date().toISOString() });
    return true;
  }

  async removeVoiceChannelMember(channelId: string, userId: string): Promise<boolean> {
    return this.voiceChannelMembers.delete(this.voiceMemberKey(channelId, userId));
  }

  async listVoiceChannelMembers(channelId: string): Promise<GroupMemberViewRecord[]> {
    const out: GroupMemberViewRecord[] = [];
    for (const m of this.voiceChannelMembers.values()) {
      if (m.channelId !== channelId) continue;
      const u = this.users.get(m.userId);
      if (!u || u.isDisabled) continue;
      out.push({
        userId: u.id,
        playerId: u.playerId,
        displayName: u.displayName,
        avatarKey: u.avatarKey,
        role: m.role,
        lastSeenAt: u.lastSeenAt,
        joinedAt: m.joinedAt,
      });
    }
    return out.sort((a, b) => {
      if (a.role !== b.role) return a.role === "owner" ? -1 : 1;
      return a.displayName.localeCompare(b.displayName);
    });
  }

  async touchVoiceChannelActivity(channelId: string): Promise<void> {
    const ch = this.voiceChannels.get(channelId);
    if (ch) ch.updatedAt = new Date().toISOString();
  }

  async pruneInactiveVoiceChannels(cutoffIso: string, activeChannelIds: string[]): Promise<number> {
    const activeSet = new Set(activeChannelIds);
    let count = 0;
    for (const [id, ch] of this.voiceChannels.entries()) {
      if (!activeSet.has(id) && ch.updatedAt < cutoffIso) {
        await this.deleteVoiceChannel(id);
        count += 1;
      }
    }
    return count;
  }

  async listServerChannels(serverId: string): Promise<ServerChannelRecord[]> {
    return Array.from(this.serverChannels.values())
      .filter((c) => c.serverId === serverId)
      .sort((a, b) => a.position - b.position || a.createdAt.localeCompare(b.createdAt));
  }

  async getServerChannelById(channelId: string): Promise<ServerChannelRecord | null> {
    return this.serverChannels.get(channelId) ?? null;
  }

  async createServerChannel(input: {
    serverId: string;
    name: string;
    description: string;
    type: ServerChannelType;
    category: string;
    position: number;
    maxParticipants?: number;
  }): Promise<ServerChannelRecord> {
    const ch: ServerChannelRecord = {
      id: randomUUID(),
      serverId: input.serverId,
      name: input.name,
      description: input.description,
      type: input.type,
      category: input.category,
      position: input.position,
      maxParticipants: input.maxParticipants ?? 16,
      createdAt: new Date().toISOString(),
    };
    this.serverChannels.set(ch.id, ch);
    return ch;
  }

  async updateServerChannel(
    channelId: string,
    patch: Partial<Pick<ServerChannelRecord, "name" | "description" | "maxParticipants">>
  ): Promise<ServerChannelRecord | null> {
    const ch = this.serverChannels.get(channelId);
    if (!ch) return null;
    Object.assign(ch, patch);
    return ch;
  }

  async deleteServerChannel(channelId: string): Promise<boolean> {
    const deleted = this.serverChannels.delete(channelId);
    if (deleted) {
      this.serverChannelMessages = this.serverChannelMessages.filter((m) => m.channelId !== channelId);
    }
    return deleted;
  }

  async listServerChannelMessages(channelId: string, limit = 50): Promise<ServerChannelMessageViewRecord[]> {
    const lim = Math.min(Math.max(limit, 1), 100);
    return this.serverChannelMessages
      .filter((m) => m.channelId === channelId)
      .slice(-lim)
      .map((m) => {
        const u = this.users.get(m.senderId);
        const mem = this.gameServerMembers.get(this.serverMemberKey(m.serverId, m.senderId));
        return {
          id: m.id,
          channelId: m.channelId,
          serverId: m.serverId,
          senderId: m.senderId,
          senderDisplayName: u?.displayName ?? "Player",
          senderAvatarKey: u?.avatarKey ?? "pixel-1",
          senderRole: mem?.role ?? "member",
          content: m.content,
          createdAt: m.createdAt,
        };
      });
  }

  async createServerChannelMessage(
    channelId: string,
    serverId: string,
    senderId: string,
    content: string
  ): Promise<ServerChannelMessageViewRecord> {
    const rec = {
      id: randomUUID(),
      channelId,
      serverId,
      senderId,
      content,
      createdAt: new Date().toISOString(),
    };
    this.serverChannelMessages.push(rec);
    await this.touchGameServerActivity(serverId);
    const u = this.users.get(senderId);
    const mem = this.gameServerMembers.get(this.serverMemberKey(serverId, senderId));
    return {
      id: rec.id,
      channelId: rec.channelId,
      serverId: rec.serverId,
      senderId: rec.senderId,
      senderDisplayName: u?.displayName ?? "Player",
      senderAvatarKey: u?.avatarKey ?? "pixel-1",
      senderRole: mem?.role ?? "member",
      content: rec.content,
      createdAt: rec.createdAt,
    };
  }

  private blockKey(blockerId: string, blockedId: string): string {
    return `${blockerId}::${blockedId}`;
  }

  async blockUser(blockerId: string, blockedId: string): Promise<void> {
    if (blockerId === blockedId) return;
    const key = this.blockKey(blockerId, blockedId);
    if (!this.userBlocks.has(key)) this.userBlocks.set(key, new Date().toISOString());
  }

  async unblockUser(blockerId: string, blockedId: string): Promise<boolean> {
    return this.userBlocks.delete(this.blockKey(blockerId, blockedId));
  }

  async isBlockedEitherWay(userA: string, userB: string): Promise<boolean> {
    return (
      this.userBlocks.has(this.blockKey(userA, userB)) ||
      this.userBlocks.has(this.blockKey(userB, userA))
    );
  }

  async getBlockStatus(viewerId: string, peerId: string): Promise<{ blockedByMe: boolean; blockedMe: boolean }> {
    return {
      blockedByMe: this.userBlocks.has(this.blockKey(viewerId, peerId)),
      blockedMe: this.userBlocks.has(this.blockKey(peerId, viewerId)),
    };
  }

  async listBlockedUsers(blockerId: string): Promise<BlockedUserViewRecord[]> {
    const out: BlockedUserViewRecord[] = [];
    for (const [key, blockedAt] of this.userBlocks.entries()) {
      const [bId, targetId] = key.split("::");
      if (bId !== blockerId) continue;
      const u = this.users.get(targetId);
      if (!u) continue;
      out.push({
        userId: u.id,
        playerId: u.playerId,
        displayName: u.displayName,
        avatarKey: u.avatarKey,
        blockedAt,
      });
    }
    return out;
  }

  async getOrCreateDmConversation(userA: string, userB: string): Promise<DmConversationRecord> {
    const [a, b] = userA < userB ? [userA, userB] : [userB, userA];
    for (const c of this.dmConversations.values()) {
      if (c.userAId === a && c.userBId === b) return c;
    }
    const now = new Date().toISOString();
    const conv: DmConversationRecord = {
      id: randomUUID(),
      userAId: a,
      userBId: b,
      userALastReadAt: now,
      userBLastReadAt: now,
      lastMessageAt: now,
      createdAt: now,
    };
    this.dmConversations.set(conv.id, conv);
    return conv;
  }

  async getDmConversationById(conversationId: string): Promise<DmConversationRecord | null> {
    return this.dmConversations.get(conversationId) ?? null;
  }

  async listDmConversationsForUser(userId: string): Promise<DmConversationViewRecord[]> {
    const out: DmConversationViewRecord[] = [];
    for (const c of this.dmConversations.values()) {
      if (c.userAId !== userId && c.userBId !== userId) continue;
      const peerId = c.userAId === userId ? c.userBId : c.userAId;
      const peer = this.users.get(peerId);
      if (!peer || peer.isDisabled) continue;
      const myLastRead = c.userAId === userId ? c.userALastReadAt : c.userBLastReadAt;
      const peerLastRead = c.userAId === userId ? c.userBLastReadAt : c.userALastReadAt;

      const msgs = Array.from(this.dmMessages.values())
        .filter((m) => m.conversationId === c.id)
        .sort((x, y) => x.createdAt.localeCompare(y.createdAt));
      const last = msgs[msgs.length - 1];
      let preview = "No messages yet";
      if (last) {
        if (last.deletedAt) preview = "Message deleted";
        else if (last.content.trim()) preview = last.content.slice(0, 80);
        else if (last.imageData) preview = "📷 Image attachment";
      }
      const unreadCount = msgs.filter(
        (m) => m.senderId !== userId && !m.deletedAt && m.createdAt > myLastRead
      ).length;
      const block = await this.getBlockStatus(userId, peerId);
      out.push({
        id: c.id,
        peerUserId: peer.id,
        peerPlayerId: peer.playerId,
        peerDisplayName: peer.displayName,
        peerAvatarKey: peer.avatarKey,
        peerLastSeenAt: peer.lastSeenAt,
        lastMessagePreview: preview,
        lastMessageAt: last ? last.createdAt : c.lastMessageAt,
        unreadCount,
        peerLastReadAt: peerLastRead,
        blockedByMe: block.blockedByMe,
        blockedMe: block.blockedMe,
      });
    }
    return out.sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt));
  }

  async countTotalDmUnread(userId: string): Promise<number> {
    const convs = await this.listDmConversationsForUser(userId);
    return convs.reduce((acc, c) => acc + c.unreadCount, 0);
  }

  async markDmConversationRead(conversationId: string, userId: string): Promise<string> {
    const c = this.dmConversations.get(conversationId);
    const now = new Date().toISOString();
    if (!c) return now;
    if (c.userAId === userId) c.userALastReadAt = now;
    else if (c.userBId === userId) c.userBLastReadAt = now;
    return now;
  }

  private hydrateDmMessage(
    m: {
      id: string;
      conversationId: string;
      senderId: string;
      content: string;
      imageData: string | null;
      replyToId: string | null;
      editedAt: string | null;
      deletedAt: string | null;
      createdAt: string;
    },
    viewerId: string
  ): DmMessageViewRecord {
    const sender = this.users.get(m.senderId);
    const replyRaw = m.replyToId ? this.dmMessages.get(m.replyToId) : undefined;
    const replySender = replyRaw ? this.users.get(replyRaw.senderId) : undefined;
    const reacts = this.dmMessageReactions.get(m.id);
    const emojiCounts = new Map<string, { count: number; reactedByMe: boolean }>();
    if (reacts) {
      for (const entry of reacts) {
        const [uid, emoji] = entry.split("::");
        const cur = emojiCounts.get(emoji) ?? { count: 0, reactedByMe: false };
        cur.count += 1;
        if (uid === viewerId) cur.reactedByMe = true;
        emojiCounts.set(emoji, cur);
      }
    }
    return {
      id: m.id,
      conversationId: m.conversationId,
      senderId: m.senderId,
      senderDisplayName: sender?.displayName ?? "Player",
      senderAvatarKey: sender?.avatarKey ?? "pixel-1",
      content: m.deletedAt ? "" : m.content,
      imageData: m.deletedAt ? null : m.imageData,
      replyToId: m.replyToId,
      replyTo: replyRaw
        ? {
            id: replyRaw.id,
            senderId: replyRaw.senderId,
            senderDisplayName: replySender?.displayName ?? "Player",
            content: replyRaw.deletedAt ? "Message deleted" : replyRaw.content,
            deleted: Boolean(replyRaw.deletedAt),
          }
        : null,
      reactions: m.deletedAt
        ? []
        : Array.from(emojiCounts.entries()).map(([emoji, v]) => ({
            emoji,
            count: v.count,
            reactedByMe: v.reactedByMe,
          })),
      editedAt: m.editedAt,
      deletedAt: m.deletedAt,
      createdAt: m.createdAt,
    };
  }

  async listDmMessages(opts: {
    conversationId: string;
    viewerId: string;
    limit?: number;
    before?: string;
  }): Promise<{ messages: DmMessageViewRecord[]; hasMore: boolean }> {
    const limit = Math.min(Math.max(opts.limit ?? 50, 1), 100);
    let list = Array.from(this.dmMessages.values()).filter((m) => m.conversationId === opts.conversationId);
    if (opts.before) list = list.filter((m) => m.createdAt < opts.before!);
    list.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const hasMore = list.length > limit;
    const sliced = hasMore ? list.slice(list.length - limit) : list;
    return {
      messages: sliced.map((m) => this.hydrateDmMessage(m, opts.viewerId)),
      hasMore,
    };
  }

  async getDmMessageById(messageId: string, viewerId: string): Promise<DmMessageViewRecord | null> {
    const m = this.dmMessages.get(messageId);
    return m ? this.hydrateDmMessage(m, viewerId) : null;
  }

  async createDmMessage(input: {
    conversationId: string;
    senderId: string;
    content: string;
    imageData?: string | null;
    replyToId?: string | null;
  }): Promise<DmMessageViewRecord> {
    const now = new Date().toISOString();
    const rec = {
      id: randomUUID(),
      conversationId: input.conversationId,
      senderId: input.senderId,
      content: input.content,
      imageData: input.imageData ?? null,
      replyToId: input.replyToId ?? null,
      editedAt: null,
      deletedAt: null,
      createdAt: now,
    };
    this.dmMessages.set(rec.id, rec);
    const c = this.dmConversations.get(input.conversationId);
    if (c) {
      c.lastMessageAt = now;
      if (c.userAId === input.senderId) c.userALastReadAt = now;
      else if (c.userBId === input.senderId) c.userBLastReadAt = now;
    }
    return this.hydrateDmMessage(rec, input.senderId);
  }

  async editDmMessage(messageId: string, senderId: string, content: string): Promise<DmMessageViewRecord | null> {
    const m = this.dmMessages.get(messageId);
    if (!m || m.senderId !== senderId || m.deletedAt) return null;
    m.content = content;
    m.editedAt = new Date().toISOString();
    return this.hydrateDmMessage(m, senderId);
  }

  async deleteDmMessage(messageId: string, senderId: string): Promise<boolean> {
    const m = this.dmMessages.get(messageId);
    if (!m || m.senderId !== senderId || m.deletedAt) return false;
    m.deletedAt = new Date().toISOString();
    m.content = "";
    m.imageData = null;
    return true;
  }

  async toggleDmMessageReaction(
    messageId: string,
    userId: string,
    emoji: string
  ): Promise<GroupMessageReactionSummary[] | null> {
    const m = this.dmMessages.get(messageId);
    if (!m || m.deletedAt) return null;
    let set = this.dmMessageReactions.get(messageId);
    if (!set) {
      set = new Set();
      this.dmMessageReactions.set(messageId, set);
    }
    const key = `${userId}::${emoji}`;
    if (set.has(key)) set.delete(key);
    else set.add(key);
    return this.hydrateDmMessage(m, userId).reactions;
  }

  async createDmReport(input: {
    reporterId: string;
    reportedUserId: string;
    conversationId?: string | null;
    messageId?: string | null;
    reason: string;
  }): Promise<{ id: string; createdAt: string }> {
    const rec = {
      id: randomUUID(),
      reporterId: input.reporterId,
      reportedUserId: input.reportedUserId,
      conversationId: input.conversationId ?? null,
      messageId: input.messageId ?? null,
      reason: input.reason,
      createdAt: new Date().toISOString(),
    };
    this.dmReports.push(rec);
    return { id: rec.id, createdAt: rec.createdAt };
  }

  async createNotification(input: {
    userId: string;
    category: NotificationCategory;
    type: string;
    title: string;
    body: string;
    link: string;
    actorId?: string | null;
    actorDisplayName?: string | null;
    actorAvatarKey?: string | null;
    dedupeKey?: string | null;
  }): Promise<NotificationRecord | null> {
    if (input.dedupeKey) {
      for (const n of this.notifications.values()) {
        if (n.userId === input.userId && n.dedupeKey === input.dedupeKey) return null;
      }
    }
    const rec: NotificationRecord = {
      id: randomUUID(),
      userId: input.userId,
      category: input.category,
      type: input.type,
      title: input.title,
      body: input.body,
      link: input.link,
      actorId: input.actorId ?? null,
      actorDisplayName: input.actorDisplayName ?? null,
      actorAvatarKey: input.actorAvatarKey ?? null,
      dedupeKey: input.dedupeKey ?? null,
      isRead: false,
      createdAt: new Date().toISOString(),
    };
    this.notifications.set(rec.id, rec);
    return rec;
  }

  async listNotifications(opts: {
    userId: string;
    category?: NotificationCategory;
    limit?: number;
    before?: string;
  }): Promise<{ notifications: NotificationRecord[]; hasMore: boolean }> {
    const limit = Math.min(Math.max(opts.limit ?? 25, 1), 100);
    let list = Array.from(this.notifications.values()).filter((n) => n.userId === opts.userId);
    if (opts.category) list = list.filter((n) => n.category === opts.category);
    if (opts.before) list = list.filter((n) => n.createdAt < opts.before!);
    list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const hasMore = list.length > limit;
    return { notifications: list.slice(0, limit), hasMore };
  }

  async countUnreadNotifications(userId: string): Promise<number> {
    let cnt = 0;
    for (const n of this.notifications.values()) {
      if (n.userId === userId && !n.isRead) cnt += 1;
    }
    return cnt;
  }

  async markNotificationRead(id: string, userId: string): Promise<boolean> {
    const n = this.notifications.get(id);
    if (!n || n.userId !== userId) return false;
    n.isRead = true;
    return true;
  }

  async markAllNotificationsRead(userId: string): Promise<number> {
    let count = 0;
    for (const n of this.notifications.values()) {
      if (n.userId === userId && !n.isRead) {
        n.isRead = true;
        count += 1;
      }
    }
    return count;
  }

  async deleteNotification(id: string, userId: string): Promise<boolean> {
    const n = this.notifications.get(id);
    if (!n || n.userId !== userId) return false;
    return this.notifications.delete(id);
  }

  async clearReadNotifications(userId: string): Promise<number> {
    let count = 0;
    for (const [id, n] of this.notifications.entries()) {
      if (n.userId === userId && n.isRead) {
        this.notifications.delete(id);
        count += 1;
      }
    }
    return count;
  }

  async getNotificationPreferences(userId: string): Promise<NotificationPreferencesRecord> {
    const existing = this.notificationPrefs.get(userId);
    if (existing) return existing;
    const def: NotificationPreferencesRecord = {
      userId,
      directMessages: true,
      friendRequests: true,
      groups: true,
      servers: true,
      voiceInvites: true,
      systemAnnouncements: true,
      updatedAt: new Date().toISOString(),
    };
    this.notificationPrefs.set(userId, def);
    return def;
  }

  async updateNotificationPreferences(
    userId: string,
    patch: Partial<
      Pick<
        NotificationPreferencesRecord,
        "directMessages" | "friendRequests" | "groups" | "servers" | "voiceInvites" | "systemAnnouncements"
      >
    >
  ): Promise<NotificationPreferencesRecord> {
    const cur = await this.getNotificationPreferences(userId);
    const next: NotificationPreferencesRecord = {
      ...cur,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    this.notificationPrefs.set(userId, next);
    return next;
  }

  private computeMemoryRanked(
    gameType?: string,
    period: LeaderboardPeriod = "all",
    excludeMatchId?: string
  ): LeaderboardEntry[] {
    const now = Date.now();
    const cutoffMs =
      period === "daily"
        ? now - 24 * 60 * 60 * 1000
        : period === "weekly"
          ? now - 7 * 24 * 60 * 60 * 1000
          : period === "monthly"
            ? now - 30 * 24 * 60 * 60 * 1000
            : 0;

    const byUser = new Map<
      string,
      {
        user: UserRecord;
        gamesPlayed: number;
        wins: number;
        losses: number;
        totalScore: number;
        bestScore: number;
        lastPlayedAt: string;
      }
    >();

    for (const m of this.matches) {
      if (excludeMatchId && m.id === excludeMatchId) continue;
      if (gameType && gameType !== "all" && m.gameType !== gameType) continue;
      const endedMs = Date.parse(m.endedAt);
      if (cutoffMs > 0 && endedMs < cutoffMs) continue;

      for (const mp of m.players) {
        if (!mp.userId) continue;
        const user = this.users.get(mp.userId);
        if (!user || user.isDisabled) continue;
        const cur = byUser.get(user.id) ?? {
          user,
          gamesPlayed: 0,
          wins: 0,
          losses: 0,
          totalScore: 0,
          bestScore: 0,
          lastPlayedAt: m.endedAt,
        };
        cur.gamesPlayed += 1;
        if (mp.result === "win") cur.wins += 1;
        else if (mp.result === "loss") cur.losses += 1;
        cur.totalScore += mp.score;
        if (mp.score > cur.bestScore) cur.bestScore = mp.score;
        if (Date.parse(m.endedAt) > Date.parse(cur.lastPlayedAt)) cur.lastPlayedAt = m.endedAt;
        byUser.set(user.id, cur);
      }
    }

    const sorted = Array.from(byUser.values())
      .map((s) => ({
        userId: s.user.id,
        playerId: s.user.playerId,
        displayName: s.user.displayName,
        avatarKey: s.user.avatarKey,
        gamesPlayed: s.gamesPlayed,
        wins: s.wins,
        losses: s.losses,
        winRate: Math.round((s.wins / Math.max(1, s.gamesPlayed)) * 100),
        totalScore: s.totalScore,
        bestScore: s.bestScore,
        lastPlayedAt: s.lastPlayedAt,
      }))
      .sort(
        (a, b) =>
          b.wins - a.wins ||
          b.winRate - a.winRate ||
          b.totalScore - a.totalScore ||
          b.gamesPlayed - a.gamesPlayed ||
          Date.parse(b.lastPlayedAt) - Date.parse(a.lastPlayedAt)
      );

    return sorted.map((item, idx) => ({ ...item, rank: idx + 1 }));
  }

  async getLeaderboard(opts: {
    gameType?: string;
    period?: LeaderboardPeriod;
    page?: number;
    limit?: number;
    search?: string;
    viewerUserId?: string | null;
  }): Promise<LeaderboardResult> {
    const period = opts.period ?? "all";
    const page = Math.max(1, opts.page ?? 1);
    const limit = Math.min(50, Math.max(1, opts.limit ?? 20));
    const allRanked = this.computeMemoryRanked(opts.gameType, period);

    const gameCounts = new Map<string, number>();
    for (const m of this.matches) {
      if (m.players.some((p) => p.userId)) {
        gameCounts.set(m.gameType, (gameCounts.get(m.gameType) ?? 0) + 1);
      }
    }
    const availableGames = Array.from(gameCounts.entries())
      .map(([gameType, matchCount]) => ({ gameType, matchCount }))
      .sort((a, b) => b.matchCount - a.matchCount);

    const q = opts.search?.trim().toLowerCase() ?? "";
    const filtered = q
      ? allRanked.filter(
          (e) =>
            e.displayName.toLowerCase().includes(q) ||
            e.playerId.toLowerCase().includes(q)
        )
      : allRanked;

    const totalPlayers = filtered.length;
    const totalPages = Math.max(1, Math.ceil(totalPlayers / limit));
    const offset = (page - 1) * limit;
    const entries = filtered.slice(offset, offset + limit);

    let myRank: LeaderboardResult["myRank"] = null;
    if (opts.viewerUserId) {
      const mine = allRanked.find((e) => e.userId === opts.viewerUserId) ?? null;
      const viewerGames = new Set<string>();
      let latestMatchId: string | undefined;
      for (const m of this.matches) {
        if (m.players.some((p) => p.userId === opts.viewerUserId)) {
          viewerGames.add(m.gameType);
          if (!latestMatchId) latestMatchId = m.id;
        }
      }
      let rankDelta: number | null = null;
      if (mine && latestMatchId) {
        const prevRanked = this.computeMemoryRanked(opts.gameType, period, latestMatchId);
        const prevMine = prevRanked.find((e) => e.userId === opts.viewerUserId);
        if (prevMine) rankDelta = prevMine.rank - mine.rank;
      }
      myRank = {
        rank: mine?.rank ?? null,
        gamesPlayed: mine?.gamesPlayed ?? 0,
        wins: mine?.wins ?? 0,
        losses: mine?.losses ?? 0,
        winRate: mine?.winRate ?? 0,
        totalScore: mine?.totalScore ?? 0,
        bestScore: mine?.bestScore ?? 0,
        gamesRankedIn: viewerGames.size,
        rankDelta,
      };
    }

    return { entries, totalPlayers, page, totalPages, availableGames, myRank };
  }

  async getPublicPlayerProfile(userId: string): Promise<PublicPlayerProfile | null> {
    const user = this.users.get(userId);
    if (!user || user.isDisabled) return null;

    const allGlobal = this.computeMemoryRanked("all", "all");
    const globalEntry = allGlobal.find((e) => e.userId === userId) ?? null;

    const byGame = new Map<string, PublicPlayerGameStat>();
    const recentMatches: PublicPlayerProfile["recentMatches"] = [];

    for (const m of this.matches) {
      const self = m.players.find((p) => p.userId === userId);
      if (!self) continue;
      if (recentMatches.length < 15) {
        recentMatches.push({
          id: m.id,
          gameType: m.gameType,
          endedAt: m.endedAt,
          score: self.score,
          placement: self.placement,
          result: self.result,
          playerCount: m.players.length,
        });
      }
      const cur = byGame.get(m.gameType) ?? {
        gameType: m.gameType,
        gamesPlayed: 0,
        wins: 0,
        losses: 0,
        winRate: 0,
        totalScore: 0,
        bestScore: 0,
      };
      cur.gamesPlayed += 1;
      if (self.result === "win") cur.wins += 1;
      else if (self.result === "loss") cur.losses += 1;
      cur.totalScore += self.score;
      if (self.score > cur.bestScore) cur.bestScore = self.score;
      cur.winRate = Math.round((cur.wins / Math.max(1, cur.gamesPlayed)) * 100);
      byGame.set(m.gameType, cur);
    }

    const records = await this.listUserRecords(userId);
    return {
      user: {
        id: user.id,
        playerId: user.playerId,
        displayName: user.displayName,
        avatarKey: user.avatarKey,
        createdAt: user.createdAt,
        lastSeenAt: user.lastSeenAt,
      },
      totals: {
        gamesPlayed: globalEntry?.gamesPlayed ?? 0,
        wins: globalEntry?.wins ?? 0,
        losses: globalEntry?.losses ?? 0,
        winRate: globalEntry?.winRate ?? 0,
        totalScore: globalEntry?.totalScore ?? 0,
        globalRank: globalEntry?.rank ?? null,
      },
      gameStats: Array.from(byGame.values()).sort((a, b) => b.wins - a.wins || b.gamesPlayed - a.gamesPlayed),
      records,
      recentMatches,
    };
  }

  async adminDeleteMatch(matchId: string): Promise<boolean> {
    const idx = this.matches.findIndex((m) => m.id === matchId);
    if (idx === -1) return false;
    this.matches.splice(idx, 1);
    return true;
  }

  async adminUpdateMatchPlayer(
    matchId: string,
    playerId: string,
    patch: { score?: number; placement?: number; result?: string }
  ): Promise<boolean> {
    const m = this.matches.find((x) => x.id === matchId);
    if (!m) return false;
    const mp = m.players.find((p) => p.id === playerId);
    if (!mp) return false;
    if (typeof patch.score === "number") mp.score = patch.score;
    if (typeof patch.placement === "number") mp.placement = patch.placement;
    if (patch.result) mp.result = patch.result;
    return true;
  }

  async adminResetUserStats(userId: string): Promise<void> {
    for (const m of this.matches) {
      m.players = m.players.filter((p) => p.userId !== userId);
    }
    this.matches = this.matches.filter((m) => m.players.length > 0);
    for (const k of Array.from(this.records.keys())) {
      if (k.startsWith(`${userId}:`)) this.records.delete(k);
    }
  }

  async adminListAllServers() {
    return Array.from(this.gameServers.values()).map((s) => ({
      id: s.id,
      name: s.name,
      gameId: s.gameId,
      visibility: s.visibility,
      ownerId: s.ownerId,
      ownerName: this.users.get(s.ownerId)?.displayName ?? "Unknown",
      memberCount: Array.from(this.gameServerMembers.values()).filter((m) => m.serverId === s.id).length,
      maxPlayers: s.maxPlayers,
      createdAt: s.createdAt,
    }));
  }

  async adminListAllVoiceChannels() {
    return Array.from(this.voiceChannels.values()).map((v) => ({
      id: v.id,
      name: v.name,
      visibility: v.visibility,
      creatorId: v.ownerId,
      maxParticipants: v.maxParticipants,
      createdAt: v.createdAt,
    }));
  }
}
