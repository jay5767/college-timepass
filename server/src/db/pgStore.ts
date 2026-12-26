import { randomBytes, randomInt, randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Pool } from "pg";
import type {
  AdminAuditRecord,
  AdminDashboardStats,
  AppDownloadPlatform,
  AppDownloadRecord,
  BlockedUserViewRecord,
  DmConversationRecord,
  DmConversationViewRecord,
  DmMessageViewRecord,
  FeedbackRecord,
  FeedbackStatus,
  FriendProfileRecord,
  FriendRequestRecord,
  FriendRequestStatus,
  FriendRequestViewRecord,
  GameServerMemberViewRecord,
  GameServerRecord,
  GroupInvitationRecord,
  GroupInvitationViewRecord,
  GroupInviteStatus,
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

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function generatePlayerId(): string {
  return String(randomInt(10_000_000, 100_000_000));
}

function mapUser(r: Record<string, unknown>): UserRecord {
  return {
    id: String(r.id),
    playerId: String(r.player_id ?? ""),
    email: r.email ? String(r.email) : null,
    displayName: String(r.display_name),
    avatarKey: String(r.avatar_key ?? "pixel-1"),
    googleSub: r.google_sub ? String(r.google_sub) : null,
    githubId: r.github_id ? String(r.github_id) : null,
    isDisabled: Boolean(r.is_disabled),
    createdAt: new Date(String(r.created_at)).toISOString(),
    lastSeenAt: new Date(String(r.last_seen_at)).toISOString(),
  };
}

export class PgDataStore implements IDataStore {
  private pool: Pool;

  constructor(databaseUrl: string) {
    this.pool = new Pool({
      connectionString: databaseUrl,
      ssl: process.env.ENVIRONMENT === "production" ? { rejectUnauthorized: false } : undefined,
    });
  }

  async init(): Promise<void> {
    const schemaPath = path.join(__dirname, "schema.sql");
    const sql = fs.readFileSync(schemaPath, "utf8");
    await this.pool.query(sql);

    // Backfill unique 8-digit PUBG-style player_id for any legacy users
    const missing = await this.pool.query(`SELECT id FROM users WHERE player_id IS NULL OR player_id = ''`);
    for (const row of missing.rows as Array<{ id: string }>) {
      for (let attempt = 0; attempt < 15; attempt++) {
        const candidate = generatePlayerId();
        try {
          await this.pool.query(
            `UPDATE users SET player_id = $2 WHERE id = $1 AND (player_id IS NULL OR player_id = '')`,
            [row.id, candidate]
          );
          break;
        } catch (err) {
          const code = (err as { code?: string }).code;
          if (code !== "23505") throw err;
        }
      }
    }
  }

  async pruneOldLogs(): Promise<void> {
    // Permanent storage mode: logs are retained until explicitly deleted by an admin.
  }

  async checkAndIncrementRateLimit(
    key: string,
    limit: number,
    windowMs: number,
    nowMs = Date.now()
  ): Promise<{ allowed: boolean; count: number }> {
    const res = await this.pool.query(`SELECT count, window_start FROM rate_limits WHERE key = $1`, [key]);
    const row = res.rows[0] as { count: number; window_start: string } | undefined;
    const nowIso = new Date(nowMs).toISOString();
    if (!row || nowMs - Date.parse(row.window_start) >= windowMs) {
      await this.pool.query(
        `INSERT INTO rate_limits (key, count, window_start) VALUES ($1, 1, $2)
         ON CONFLICT (key) DO UPDATE SET count = 1, window_start = $2`,
        [key, nowIso]
      );
      return { allowed: true, count: 1 };
    }
    if (row.count >= limit) return { allowed: false, count: row.count };
    const next = row.count + 1;
    await this.pool.query(`UPDATE rate_limits SET count = $2 WHERE key = $1`, [key, next]);
    return { allowed: true, count: next };
  }

  async getUserById(id: string): Promise<UserRecord | null> {
    const res = await this.pool.query(`SELECT * FROM users WHERE id = $1`, [id]);
    return res.rows[0] ? mapUser(res.rows[0]) : null;
  }

  async getUserByEmail(email: string): Promise<UserRecord | null> {
    const res = await this.pool.query(`SELECT * FROM users WHERE email = $1`, [email.toLowerCase()]);
    return res.rows[0] ? mapUser(res.rows[0]) : null;
  }

  async getUserByGoogleSub(sub: string): Promise<UserRecord | null> {
    const res = await this.pool.query(`SELECT * FROM users WHERE google_sub = $1`, [sub]);
    return res.rows[0] ? mapUser(res.rows[0]) : null;
  }

  async getUserByGithubId(githubId: string): Promise<UserRecord | null> {
    const res = await this.pool.query(`SELECT * FROM users WHERE github_id = $1`, [githubId]);
    return res.rows[0] ? mapUser(res.rows[0]) : null;
  }

  async createUser(input: {
    email: string | null;
    displayName: string;
    avatarKey?: string;
    googleSub?: string | null;
    githubId?: string | null;
  }): Promise<UserRecord> {
    const id = randomUUID();
    for (let attempt = 0; attempt < 15; attempt++) {
      const playerId = generatePlayerId();
      try {
        const res = await this.pool.query(
          `INSERT INTO users (id, player_id, email, display_name, avatar_key, google_sub, github_id)
           VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
          [
            id,
            playerId,
            input.email ? input.email.toLowerCase() : null,
            input.displayName,
            input.avatarKey ?? "pixel-1",
            input.googleSub ?? null,
            input.githubId ?? null,
          ]
        );
        return mapUser(res.rows[0]);
      } catch (err) {
        const code = (err as { code?: string; constraint?: string }).code;
        const constraint = (err as { constraint?: string }).constraint ?? "";
        if (code === "23505" && constraint.includes("player_id") && attempt < 14) {
          continue;
        }
        throw err;
      }
    }
    throw new Error("Failed to allocate unique player ID");
  }

  async updateUser(
    id: string,
    patch: Partial<Pick<UserRecord, "email" | "displayName" | "avatarKey" | "googleSub" | "githubId" | "isDisabled" | "lastSeenAt">>
  ): Promise<UserRecord | null> {
    const current = await this.getUserById(id);
    if (!current) return null;
    const merged = { ...current, ...patch };
    const res = await this.pool.query(
      `UPDATE users SET email=$2, display_name=$3, avatar_key=$4, google_sub=$5, github_id=$6, is_disabled=$7, last_seen_at=$8
       WHERE id=$1 RETURNING *`,
      [id, merged.email, merged.displayName, merged.avatarKey, merged.googleSub, merged.githubId, merged.isDisabled, merged.lastSeenAt]
    );
    return res.rows[0] ? mapUser(res.rows[0]) : null;
  }

  async deleteUserAccount(id: string): Promise<void> {
    await this.pool.query(`UPDATE feedback SET user_id = NULL, contact_email = NULL WHERE user_id = $1`, [id]);
    await this.pool.query(`DELETE FROM users WHERE id = $1`, [id]);
  }

  async createSession(userId: string, tokenHash: string, expiresAt: string): Promise<SessionRecord> {
    const id = randomUUID();
    const res = await this.pool.query(
      `INSERT INTO sessions (id, user_id, token_hash, expires_at) VALUES ($1, $2, $3, $4) RETURNING *`,
      [id, userId, tokenHash, expiresAt]
    );
    const r = res.rows[0];
    return {
      id: r.id,
      userId: r.user_id,
      tokenHash: r.token_hash,
      expiresAt: new Date(r.expires_at).toISOString(),
      createdAt: new Date(r.created_at).toISOString(),
    };
  }

  async getSessionByTokenHash(tokenHash: string): Promise<SessionRecord | null> {
    const res = await this.pool.query(`SELECT * FROM sessions WHERE token_hash = $1 AND expires_at > NOW()`, [tokenHash]);
    const r = res.rows[0];
    if (!r) return null;
    return {
      id: r.id,
      userId: r.user_id,
      tokenHash: r.token_hash,
      expiresAt: new Date(r.expires_at).toISOString(),
      createdAt: new Date(r.created_at).toISOString(),
    };
  }

  async deleteSessionByTokenHash(tokenHash: string): Promise<void> {
    await this.pool.query(`DELETE FROM sessions WHERE token_hash = $1`, [tokenHash]);
  }

  async deleteAllUserSessions(userId: string): Promise<void> {
    await this.pool.query(`DELETE FROM sessions WHERE user_id = $1`, [userId]);
  }

  async createLoginCode(email: string, codeHash: string, expiresAt: string): Promise<LoginCodeRecord> {
    const id = randomUUID();
    const res = await this.pool.query(
      `INSERT INTO login_codes (id, email, code_hash, expires_at) VALUES ($1, $2, $3, $4) RETURNING *`,
      [id, email.toLowerCase(), codeHash, expiresAt]
    );
    const r = res.rows[0];
    return {
      id: r.id,
      email: r.email,
      codeHash: r.code_hash,
      expiresAt: new Date(r.expires_at).toISOString(),
      attempts: r.attempts,
      usedAt: r.used_at ? new Date(r.used_at).toISOString() : null,
    };
  }

  async getLatestActiveLoginCode(email: string): Promise<LoginCodeRecord | null> {
    const res = await this.pool.query(
      `SELECT * FROM login_codes WHERE email = $1 AND used_at IS NULL ORDER BY expires_at DESC LIMIT 1`,
      [email.toLowerCase()]
    );
    const r = res.rows[0];
    if (!r) return null;
    return {
      id: r.id,
      email: r.email,
      codeHash: r.code_hash,
      expiresAt: new Date(r.expires_at).toISOString(),
      attempts: r.attempts,
      usedAt: null,
    };
  }

  async incrementLoginCodeAttempts(id: string): Promise<number> {
    const res = await this.pool.query(`UPDATE login_codes SET attempts = attempts + 1 WHERE id = $1 RETURNING attempts`, [id]);
    return res.rows[0]?.attempts ?? 0;
  }

  async markLoginCodeUsed(id: string): Promise<void> {
    await this.pool.query(`UPDATE login_codes SET used_at = NOW() WHERE id = $1`, [id]);
  }

  async recordLoginEvent(ev: Omit<LoginEventRecord, "id" | "createdAt">): Promise<LoginEventRecord> {
    const id = randomUUID();
    const res = await this.pool.query(
      `INSERT INTO login_events (id, method, result, email_hash, ip_masked, reason) VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [id, ev.method, ev.result, ev.emailHash, ev.ipMasked, ev.reason]
    );
    const r = res.rows[0];
    return {
      id: r.id,
      method: r.method,
      result: r.result,
      emailHash: r.email_hash,
      ipMasked: r.ip_masked,
      reason: r.reason,
      createdAt: new Date(r.created_at).toISOString(),
    };
  }

  async listLoginEvents(filters?: { method?: string; result?: string; date?: string }): Promise<LoginEventRecord[]> {
    const res = await this.pool.query(`SELECT * FROM login_events ORDER BY created_at DESC LIMIT 500`);
    return res.rows
      .map((r) => ({
        id: r.id,
        method: r.method,
        result: r.result,
        emailHash: r.email_hash,
        ipMasked: r.ip_masked,
        reason: r.reason,
        createdAt: new Date(r.created_at).toISOString(),
      }))
      .filter((e) => {
        if (filters?.method && e.method !== filters.method) return false;
        if (filters?.result && e.result !== filters.result) return false;
        if (filters?.date && !e.createdAt.startsWith(filters.date)) return false;
        return true;
      });
  }

  async recordJoinEvent(ev: Omit<JoinEventRecord, "id" | "joinedAt">): Promise<JoinEventRecord> {
    const id = randomUUID();
    const res = await this.pool.query(
      `INSERT INTO join_events (id, user_id, guest_name, room_code, game_type, ip_masked) VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [id, ev.userId, ev.guestName, ev.roomCode, ev.gameType, ev.ipMasked]
    );
    const r = res.rows[0];
    return {
      id: r.id,
      userId: r.user_id,
      guestName: r.guest_name,
      roomCode: r.room_code,
      gameType: r.game_type,
      ipMasked: r.ip_masked,
      joinedAt: new Date(r.joined_at).toISOString(),
    };
  }

  async listRecentJoinEvents(limit = 200): Promise<JoinEventRecord[]> {
    const res = await this.pool.query(`SELECT * FROM join_events ORDER BY joined_at DESC LIMIT $1`, [limit]);
    return res.rows.map((r) => ({
      id: r.id,
      userId: r.user_id,
      guestName: r.guest_name,
      roomCode: r.room_code,
      gameType: r.game_type,
      ipMasked: r.ip_masked,
      joinedAt: new Date(r.joined_at).toISOString(),
    }));
  }

  async recordMatch(input: {
    roomId: string | null;
    gameType: string;
    startedAt: string;
    endedAt: string;
    players: Array<{ userId: string | null; guestName: string; score: number; placement: number; result: string }>;
  }): Promise<MatchRecord> {
    const matchId = randomUUID();
    await this.pool.query(
      `INSERT INTO matches (id, room_id, game_type, started_at, ended_at) VALUES ($1, $2, $3, $4, $5)`,
      [matchId, input.roomId, input.gameType, input.startedAt, input.endedAt]
    );
    const players = [];
    for (const p of input.players) {
      const pid = randomUUID();
      await this.pool.query(
        `INSERT INTO match_players (id, match_id, user_id, guest_name, score, placement, result) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [pid, matchId, p.userId, p.guestName, p.score, p.placement, p.result]
      );
      players.push({ id: pid, matchId, ...p });
    }
    return { id: matchId, roomId: input.roomId, gameType: input.gameType, startedAt: input.startedAt, endedAt: input.endedAt, players };
  }

  async listMatches(userId?: string): Promise<MatchRecord[]> {
    const res = userId
      ? await this.pool.query(
          `SELECT DISTINCT m.* FROM matches m JOIN match_players mp ON mp.match_id = m.id WHERE mp.user_id = $1 ORDER BY m.ended_at DESC LIMIT 200`,
          [userId]
        )
      : await this.pool.query(`SELECT * FROM matches ORDER BY ended_at DESC LIMIT 200`);
    const out: MatchRecord[] = [];
    for (const r of res.rows) {
      const mpRes = await this.pool.query(`SELECT * FROM match_players WHERE match_id = $1`, [r.id]);
      out.push({
        id: r.id,
        roomId: r.room_id,
        gameType: r.game_type,
        startedAt: new Date(r.started_at).toISOString(),
        endedAt: new Date(r.ended_at).toISOString(),
        players: mpRes.rows.map((p) => ({
          id: p.id,
          matchId: p.match_id,
          userId: p.user_id,
          guestName: p.guest_name,
          score: p.score,
          placement: p.placement,
          result: p.result,
        })),
      });
    }
    return out;
  }

  async deleteUserMatchEntry(userId: string, matchId: string): Promise<boolean> {
    const res = await this.pool.query(`DELETE FROM match_players WHERE user_id = $1 AND match_id = $2`, [userId, matchId]);
    return (res.rowCount ?? 0) > 0;
  }

  async upsertRecord(userId: string, gameType: string, recordType: string, value: number, mode: "max" | "min"): Promise<void> {
    const cmp = mode === "max" ? ">" : "<";
    await this.pool.query(
      `INSERT INTO records (user_id, game_type, record_type, value) VALUES ($1, $2, $3, $4)
       ON CONFLICT (user_id, game_type, record_type) DO UPDATE
       SET value = CASE WHEN EXCLUDED.value ${cmp} records.value THEN EXCLUDED.value ELSE records.value END,
           achieved_at = CASE WHEN EXCLUDED.value ${cmp} records.value THEN NOW() ELSE records.achieved_at END`,
      [userId, gameType, recordType, value]
    );
  }

  async listUserRecords(userId: string): Promise<UserRecordStat[]> {
    const res = await this.pool.query(`SELECT * FROM records WHERE user_id = $1`, [userId]);
    return res.rows.map((r) => ({
      userId: r.user_id,
      gameType: r.game_type,
      recordType: r.record_type,
      value: Number(r.value),
      achievedAt: new Date(r.achieved_at).toISOString(),
    }));
  }

  async createFeedback(input: Omit<FeedbackRecord, "id" | "status" | "createdAt">): Promise<FeedbackRecord> {
    const id = randomUUID();
    const res = await this.pool.query(
      `INSERT INTO feedback (id, user_id, display_name, category, message, contact_email, ip_masked)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
      [id, input.userId, input.displayName, input.category, input.message, input.contactEmail, input.ipMasked]
    );
    const r = res.rows[0];
    return {
      id: r.id,
      userId: r.user_id,
      displayName: r.display_name,
      category: r.category,
      message: r.message,
      contactEmail: r.contact_email,
      status: r.status,
      createdAt: new Date(r.created_at).toISOString(),
      ipMasked: r.ip_masked,
    };
  }

  async listFeedback(filters?: { status?: string; category?: string }): Promise<FeedbackRecord[]> {
    const res = await this.pool.query(`SELECT * FROM feedback ORDER BY created_at DESC LIMIT 500`);
    return res.rows
      .map((r) => ({
        id: r.id,
        userId: r.user_id,
        displayName: r.display_name,
        category: r.category,
        message: r.message,
        contactEmail: r.contact_email,
        status: r.status as FeedbackStatus,
        createdAt: new Date(r.created_at).toISOString(),
        ipMasked: r.ip_masked,
      }))
      .filter((f) => {
        if (filters?.status && f.status !== filters.status) return false;
        if (filters?.category && f.category !== filters.category) return false;
        return true;
      });
  }

  async getFeedbackById(id: string): Promise<FeedbackRecord | null> {
    const res = await this.pool.query(`SELECT * FROM feedback WHERE id = $1`, [id]);
    const r = res.rows[0];
    if (!r) return null;
    return {
      id: r.id,
      userId: r.user_id,
      displayName: r.display_name,
      category: r.category,
      message: r.message,
      contactEmail: r.contact_email,
      status: r.status,
      createdAt: new Date(r.created_at).toISOString(),
      ipMasked: r.ip_masked,
    };
  }

  async updateFeedbackStatus(id: string, status: FeedbackStatus): Promise<FeedbackRecord | null> {
    await this.pool.query(`UPDATE feedback SET status = $2 WHERE id = $1`, [id, status]);
    return this.getFeedbackById(id);
  }

  async deleteFeedback(id: string): Promise<boolean> {
    const res = await this.pool.query(`DELETE FROM feedback WHERE id = $1`, [id]);
    return (res.rowCount ?? 0) > 0;
  }

  async listUsers(search?: string): Promise<Array<UserRecord & { matchesPlayed: number }>> {
    const q = search?.trim() ? `%${search.trim().toLowerCase()}%` : null;
    const res = q
      ? await this.pool.query(
          `SELECT u.*, (SELECT COUNT(*)::int FROM match_players mp WHERE mp.user_id = u.id) AS matches_played
           FROM users u WHERE LOWER(u.display_name) LIKE $1 ORDER BY u.created_at DESC LIMIT 300`,
          [q]
        )
      : await this.pool.query(
          `SELECT u.*, (SELECT COUNT(*)::int FROM match_players mp WHERE mp.user_id = u.id) AS matches_played
           FROM users u ORDER BY u.created_at DESC LIMIT 300`
        );
    return res.rows.map((r) => ({ ...mapUser(r), matchesPlayed: Number(r.matches_played ?? 0) }));
  }

  async recordAdminAudit(action: string, target: string, adminIpMasked: string): Promise<AdminAuditRecord> {
    const id = randomUUID();
    const res = await this.pool.query(
      `INSERT INTO admin_audit (id, action, target, admin_ip_masked) VALUES ($1, $2, $3, $4) RETURNING *`,
      [id, action, target, adminIpMasked]
    );
    const r = res.rows[0];
    return {
      id: r.id,
      action: r.action,
      target: r.target,
      adminIpMasked: r.admin_ip_masked,
      createdAt: new Date(r.created_at).toISOString(),
    };
  }

  async listAdminAudit(): Promise<AdminAuditRecord[]> {
    const res = await this.pool.query(
      `SELECT * FROM admin_audit ORDER BY created_at DESC LIMIT 2000`
    );
    return res.rows.map((r) => ({
      id: r.id,
      action: r.action,
      target: r.target,
      adminIpMasked: r.admin_ip_masked,
      createdAt: new Date(r.created_at).toISOString(),
    }));
  }

  async getDashboardStats(): Promise<AdminDashboardStats> {
    const [uTot, uNew, j24, fbNew, lf24, dl24] = await Promise.all([
      this.pool.query(`SELECT COUNT(*)::int AS c FROM users`),
      this.pool.query(`SELECT COUNT(*)::int AS c FROM users WHERE created_at >= CURRENT_DATE`),
      this.pool.query(`SELECT COUNT(*)::int AS c FROM join_events WHERE joined_at >= NOW() - INTERVAL '24 hours'`),
      this.pool.query(`SELECT COUNT(*)::int AS c FROM feedback WHERE status = 'new'`),
      this.pool.query(`SELECT COUNT(*)::int AS c FROM login_events WHERE result IN ('failed','blocked') AND created_at >= NOW() - INTERVAL '24 hours'`),
      this.pool.query(`SELECT COUNT(*)::int AS c FROM app_downloads WHERE created_at >= NOW() - INTERVAL '24 hours'`),
    ]);
    return {
      totalUsers: uTot.rows[0]?.c ?? 0,
      newUsersToday: uNew.rows[0]?.c ?? 0,
      joins24h: j24.rows[0]?.c ?? 0,
      feedbackWaiting: fbNew.rows[0]?.c ?? 0,
      loginFailures24h: lf24.rows[0]?.c ?? 0,
      downloads24h: dl24.rows[0]?.c ?? 0,
    };
  }

  async recordAppDownload(input: Omit<AppDownloadRecord, "id" | "createdAt">): Promise<AppDownloadRecord> {
    const id = randomUUID();
    const res = await this.pool.query(
      `INSERT INTO app_downloads (id, user_id, display_name, platform, device_info, ip_masked)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [id, input.userId, input.displayName, input.platform, input.deviceInfo, input.ipMasked]
    );
    const r = res.rows[0];
    return {
      id: String(r.id),
      userId: r.user_id ? String(r.user_id) : null,
      displayName: String(r.display_name),
      platform: String(r.platform) as AppDownloadPlatform,
      deviceInfo: String(r.device_info ?? ""),
      ipMasked: String(r.ip_masked),
      createdAt: new Date(String(r.created_at)).toISOString(),
    };
  }

  async listAppDownloads(filters?: { platform?: string }): Promise<AppDownloadRecord[]> {
    const res = filters?.platform
      ? await this.pool.query(
          `SELECT * FROM app_downloads WHERE platform = $1 ORDER BY created_at DESC LIMIT 500`,
          [filters.platform]
        )
      : await this.pool.query(`SELECT * FROM app_downloads ORDER BY created_at DESC LIMIT 500`);
    return res.rows.map((r) => ({
      id: String(r.id),
      userId: r.user_id ? String(r.user_id) : null,
      displayName: String(r.display_name),
      platform: String(r.platform) as AppDownloadPlatform,
      deviceInfo: String(r.device_info ?? ""),
      ipMasked: String(r.ip_masked),
      createdAt: new Date(String(r.created_at)).toISOString(),
    }));
  }

  private mapGuest(r: Record<string, unknown>): GuestRecord {
    return {
      id: String(r.id),
      guestName: String(r.guest_name),
      ipMasked: String(r.ip_masked),
      matchesPlayed: Number(r.matches_played ?? 0),
      wins: Number(r.wins ?? 0),
      losses: Number(r.losses ?? 0),
      bestScore: Number(r.best_score ?? 0),
      lastGame: String(r.last_game ?? ""),
      isBanned: Boolean(r.is_banned),
      banReason: String(r.ban_reason ?? ""),
      firstSeenAt: new Date(String(r.first_seen_at)).toISOString(),
      lastSeenAt: new Date(String(r.last_seen_at)).toISOString(),
    };
  }

  async upsertGuestActivity(input: {
    id: string;
    guestName: string;
    ipMasked: string;
    lastGame?: string;
    matchResult?: { score: number; isWinner: boolean };
  }): Promise<GuestRecord> {
    const mp = input.matchResult ? 1 : 0;
    const w = input.matchResult?.isWinner ? 1 : 0;
    const l = input.matchResult && !input.matchResult.isWinner ? 1 : 0;
    const score = input.matchResult ? input.matchResult.score : 0;
    const game = input.lastGame ?? "";
    const res = await this.pool.query(
      `INSERT INTO guests (id, guest_name, ip_masked, matches_played, wins, losses, best_score, last_game, last_seen_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())
       ON CONFLICT (id) DO UPDATE SET
         guest_name = CASE WHEN EXCLUDED.guest_name <> '' THEN EXCLUDED.guest_name ELSE guests.guest_name END,
         ip_masked = CASE WHEN EXCLUDED.ip_masked <> '' THEN EXCLUDED.ip_masked ELSE guests.ip_masked END,
         matches_played = guests.matches_played + $4,
         wins = guests.wins + $5,
         losses = guests.losses + $6,
         best_score = GREATEST(guests.best_score, $7),
         last_game = CASE WHEN EXCLUDED.last_game <> '' THEN EXCLUDED.last_game ELSE guests.last_game END,
         last_seen_at = NOW()
       RETURNING *`,
      [input.id, input.guestName, input.ipMasked, mp, w, l, score, game]
    );
    return this.mapGuest(res.rows[0]);
  }

  async getGuestById(id: string): Promise<GuestRecord | null> {
    const res = await this.pool.query(`SELECT * FROM guests WHERE id = $1`, [id]);
    return res.rows[0] ? this.mapGuest(res.rows[0]) : null;
  }

  async isGuestBanned(id: string): Promise<boolean> {
    const res = await this.pool.query(`SELECT is_banned FROM guests WHERE id = $1`, [id]);
    return Boolean(res.rows[0]?.is_banned);
  }

  async listGuests(search?: string): Promise<GuestRecord[]> {
    const q = search?.trim();
    const res = q
      ? await this.pool.query(
          `SELECT * FROM guests WHERE guest_name ILIKE $1 OR ip_masked ILIKE $1 ORDER BY last_seen_at DESC LIMIT 500`,
          [`%${q}%`]
        )
      : await this.pool.query(`SELECT * FROM guests ORDER BY last_seen_at DESC LIMIT 500`);
    return res.rows.map((r) => this.mapGuest(r));
  }

  async setGuestBan(id: string, isBanned: boolean, banReason = ""): Promise<GuestRecord | null> {
    const res = await this.pool.query(
      `UPDATE guests SET is_banned = $2, ban_reason = $3 WHERE id = $1 RETURNING *`,
      [id, isBanned, isBanned ? banReason : ""]
    );
    return res.rows[0] ? this.mapGuest(res.rows[0]) : null;
  }

  async deleteGuest(id: string): Promise<boolean> {
    const res = await this.pool.query(`DELETE FROM guests WHERE id = $1`, [id]);
    return (res.rowCount ?? 0) > 0;
  }

  async getUserByPlayerId(playerId: string): Promise<UserRecord | null> {
    const clean = playerId.trim().replace(/^(#|id:)/i, "").trim();
    if (!/^\d{6,12}$/.test(clean)) return null;
    const res = await this.pool.query(`SELECT * FROM users WHERE player_id = $1 AND is_disabled = FALSE LIMIT 1`, [clean]);
    return res.rows[0] ? mapUser(res.rows[0]) : null;
  }

  async findUserByExactUsername(username: string): Promise<UserRecord | null> {
    const trimmed = username.trim();
    if (!trimmed) return null;
    const res = await this.pool.query(
      `SELECT * FROM users WHERE LOWER(display_name) = LOWER($1) AND is_disabled = FALSE ORDER BY created_at ASC LIMIT 1`,
      [trimmed]
    );
    return res.rows[0] ? mapUser(res.rows[0]) : null;
  }

  async findUsersByQuery(query: string): Promise<UserRecord[]> {
    const trimmed = query.trim();
    if (!trimmed) return [];
    const strippedId = trimmed.replace(/^(#|id:)/i, "").trim();
    if (/^\d{6,12}$/.test(strippedId)) {
      const byId = await this.pool.query(
        `SELECT * FROM users WHERE player_id = $1 AND is_disabled = FALSE LIMIT 1`,
        [strippedId]
      );
      if (byId.rows[0]) return [mapUser(byId.rows[0])];
    }
    const res = await this.pool.query(
      `SELECT * FROM users WHERE LOWER(display_name) = LOWER($1) AND is_disabled = FALSE ORDER BY created_at ASC LIMIT 20`,
      [trimmed]
    );
    return res.rows.map(mapUser);
  }

  async areFriends(userA: string, userB: string): Promise<boolean> {
    const res = await this.pool.query(
      `SELECT 1 FROM friendships WHERE user_id = $1 AND friend_id = $2 LIMIT 1`,
      [userA, userB]
    );
    return res.rows.length > 0;
  }

  async listFriends(userId: string): Promise<FriendProfileRecord[]> {
    const res = await this.pool.query(
      `SELECT u.id AS user_id, u.player_id, u.display_name, u.avatar_key, u.last_seen_at, f.created_at AS friends_since
       FROM friendships f
       JOIN users u ON u.id = f.friend_id
       WHERE f.user_id = $1 AND u.is_disabled = FALSE
       ORDER BY u.display_name ASC`,
      [userId]
    );
    return res.rows.map((r) => ({
      userId: String(r.user_id),
      playerId: String(r.player_id ?? ""),
      displayName: String(r.display_name),
      avatarKey: String(r.avatar_key ?? "pixel-1"),
      lastSeenAt: new Date(String(r.last_seen_at)).toISOString(),
      friendsSince: new Date(String(r.friends_since)).toISOString(),
    }));
  }

  async removeFriendship(userA: string, userB: string): Promise<boolean> {
    const res = await this.pool.query(
      `DELETE FROM friendships WHERE (user_id = $1 AND friend_id = $2) OR (user_id = $2 AND friend_id = $1)`,
      [userA, userB]
    );
    return (res.rowCount ?? 0) > 0;
  }

  private mapFriendRequest(r: Record<string, unknown>): FriendRequestRecord {
    return {
      id: String(r.id),
      senderId: String(r.sender_id),
      receiverId: String(r.receiver_id),
      status: String(r.status) as FriendRequestStatus,
      createdAt: new Date(String(r.created_at)).toISOString(),
      updatedAt: new Date(String(r.updated_at)).toISOString(),
    };
  }

  async getPendingFriendRequestBetween(userA: string, userB: string): Promise<FriendRequestRecord | null> {
    const res = await this.pool.query(
      `SELECT * FROM friend_requests
       WHERE status = 'pending' AND ((sender_id = $1 AND receiver_id = $2) OR (sender_id = $2 AND receiver_id = $1))
       LIMIT 1`,
      [userA, userB]
    );
    return res.rows[0] ? this.mapFriendRequest(res.rows[0]) : null;
  }

  async createFriendRequest(senderId: string, receiverId: string): Promise<FriendRequestRecord> {
    const id = randomUUID();
    const res = await this.pool.query(
      `INSERT INTO friend_requests (id, sender_id, receiver_id, status)
       VALUES ($1, $2, $3, 'pending') RETURNING *`,
      [id, senderId, receiverId]
    );
    return this.mapFriendRequest(res.rows[0]);
  }

  async listIncomingFriendRequests(userId: string): Promise<FriendRequestViewRecord[]> {
    const res = await this.pool.query(
      `SELECT fr.id, fr.created_at, u.id AS user_id, u.player_id, u.display_name, u.avatar_key, u.last_seen_at
       FROM friend_requests fr
       JOIN users u ON u.id = fr.sender_id
       WHERE fr.receiver_id = $1 AND fr.status = 'pending' AND u.is_disabled = FALSE
       ORDER BY fr.created_at DESC`,
      [userId]
    );
    return res.rows.map((r) => ({
      id: String(r.id),
      userId: String(r.user_id),
      playerId: String(r.player_id ?? ""),
      displayName: String(r.display_name),
      avatarKey: String(r.avatar_key ?? "pixel-1"),
      lastSeenAt: new Date(String(r.last_seen_at)).toISOString(),
      createdAt: new Date(String(r.created_at)).toISOString(),
    }));
  }

  async listOutgoingFriendRequests(userId: string): Promise<FriendRequestViewRecord[]> {
    const res = await this.pool.query(
      `SELECT fr.id, fr.created_at, u.id AS user_id, u.player_id, u.display_name, u.avatar_key, u.last_seen_at
       FROM friend_requests fr
       JOIN users u ON u.id = fr.receiver_id
       WHERE fr.sender_id = $1 AND fr.status = 'pending' AND u.is_disabled = FALSE
       ORDER BY fr.created_at DESC`,
      [userId]
    );
    return res.rows.map((r) => ({
      id: String(r.id),
      userId: String(r.user_id),
      playerId: String(r.player_id ?? ""),
      displayName: String(r.display_name),
      avatarKey: String(r.avatar_key ?? "pixel-1"),
      lastSeenAt: new Date(String(r.last_seen_at)).toISOString(),
      createdAt: new Date(String(r.created_at)).toISOString(),
    }));
  }

  async getFriendRequestById(id: string): Promise<FriendRequestRecord | null> {
    const res = await this.pool.query(`SELECT * FROM friend_requests WHERE id = $1`, [id]);
    return res.rows[0] ? this.mapFriendRequest(res.rows[0]) : null;
  }

  async acceptFriendRequest(id: string, receiverId: string): Promise<boolean> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const upd = await client.query(
        `UPDATE friend_requests SET status = 'accepted', updated_at = NOW()
         WHERE id = $1 AND receiver_id = $2 AND status = 'pending'
         RETURNING sender_id, receiver_id`,
        [id, receiverId]
      );
      if (upd.rows.length === 0) {
        await client.query("ROLLBACK");
        return false;
      }
      const senderId = String(upd.rows[0].sender_id);
      await client.query(
        `INSERT INTO friendships (user_id, friend_id) VALUES ($1, $2), ($2, $1) ON CONFLICT DO NOTHING`,
        [senderId, receiverId]
      );
      await client.query("COMMIT");
      return true;
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  }

  async declineFriendRequest(id: string, receiverId: string): Promise<boolean> {
    const res = await this.pool.query(
      `UPDATE friend_requests SET status = 'declined', updated_at = NOW()
       WHERE id = $1 AND receiver_id = $2 AND status = 'pending'`,
      [id, receiverId]
    );
    return (res.rowCount ?? 0) > 0;
  }

  async cancelFriendRequest(id: string, senderId: string): Promise<boolean> {
    const res = await this.pool.query(
      `UPDATE friend_requests SET status = 'cancelled', updated_at = NOW()
       WHERE id = $1 AND sender_id = $2 AND status = 'pending'`,
      [id, senderId]
    );
    return (res.rowCount ?? 0) > 0;
  }

  private mapGroup(r: Record<string, unknown>): GroupRecord {
    return {
      id: String(r.id),
      name: String(r.name),
      description: String(r.description ?? ""),
      iconKey: String(r.icon_key ?? "shield"),
      visibility: (String(r.visibility) === "private" ? "private" : "public") as GroupVisibility,
      ownerId: String(r.owner_id),
      inviteCode: String(r.invite_code),
      createdAt: new Date(String(r.created_at)).toISOString(),
      updatedAt: new Date(String(r.updated_at)).toISOString(),
    };
  }

  async createGroup(input: {
    name: string;
    description: string;
    iconKey: string;
    visibility: GroupVisibility;
    ownerId: string;
  }): Promise<GroupRecord> {
    const id = randomUUID();
    const inviteCode = randomBytes(6).toString("hex");
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const res = await client.query(
        `INSERT INTO groups (id, name, description, icon_key, visibility, owner_id, invite_code)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
        [id, input.name, input.description, input.iconKey, input.visibility, input.ownerId, inviteCode]
      );
      await client.query(
        `INSERT INTO group_members (group_id, user_id, role) VALUES ($1, $2, 'owner')`,
        [id, input.ownerId]
      );
      await client.query("COMMIT");
      return this.mapGroup(res.rows[0]);
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  }

  async getGroupById(groupId: string): Promise<GroupRecord | null> {
    const res = await this.pool.query(`SELECT * FROM groups WHERE id = $1`, [groupId]);
    return res.rows[0] ? this.mapGroup(res.rows[0]) : null;
  }

  async getGroupByInviteCode(inviteCode: string): Promise<GroupRecord | null> {
    const res = await this.pool.query(`SELECT * FROM groups WHERE invite_code = $1`, [inviteCode.trim()]);
    return res.rows[0] ? this.mapGroup(res.rows[0]) : null;
  }

  async updateGroup(
    groupId: string,
    patch: Partial<Pick<GroupRecord, "name" | "description" | "iconKey" | "visibility">>
  ): Promise<GroupRecord | null> {
    const current = await this.getGroupById(groupId);
    if (!current) return null;
    const merged = { ...current, ...patch };
    const res = await this.pool.query(
      `UPDATE groups SET name=$2, description=$3, icon_key=$4, visibility=$5, updated_at=NOW()
       WHERE id=$1 RETURNING *`,
      [groupId, merged.name, merged.description, merged.iconKey, merged.visibility]
    );
    return res.rows[0] ? this.mapGroup(res.rows[0]) : null;
  }

  async deleteGroup(groupId: string): Promise<boolean> {
    const res = await this.pool.query(`DELETE FROM groups WHERE id = $1`, [groupId]);
    return (res.rowCount ?? 0) > 0;
  }

  async listGroupsForUser(userId: string): Promise<GroupRecord[]> {
    const res = await this.pool.query(
      `SELECT g.*
       FROM groups g
       JOIN group_members gm ON gm.group_id = g.id
       WHERE gm.user_id = $1
       ORDER BY g.updated_at DESC, g.name ASC`,
      [userId]
    );
    return res.rows.map((r) => this.mapGroup(r));
  }

  async listDiscoverableGroups(search?: string): Promise<GroupRecord[]> {
    const q = search?.trim();
    if (q) {
      const res = await this.pool.query(
        `SELECT * FROM groups
         WHERE visibility = 'public' OR LOWER(name) LIKE LOWER($1)
         ORDER BY created_at DESC LIMIT 50`,
        [`%${q}%`]
      );
      return res.rows.map((r) => this.mapGroup(r));
    }
    const res = await this.pool.query(
      `SELECT * FROM groups WHERE visibility = 'public' ORDER BY created_at DESC LIMIT 50`
    );
    return res.rows.map((r) => this.mapGroup(r));
  }

  async listGroupMembers(groupId: string): Promise<GroupMemberViewRecord[]> {
    const res = await this.pool.query(
      `SELECT u.id AS user_id, u.player_id, u.display_name, u.avatar_key, u.last_seen_at, gm.role, gm.joined_at
       FROM group_members gm
       JOIN users u ON u.id = gm.user_id
       WHERE gm.group_id = $1 AND u.is_disabled = FALSE
       ORDER BY CASE WHEN gm.role = 'owner' THEN 0 ELSE 1 END, u.display_name ASC`,
      [groupId]
    );
    return res.rows.map((r) => ({
      userId: String(r.user_id),
      playerId: String(r.player_id ?? ""),
      displayName: String(r.display_name),
      avatarKey: String(r.avatar_key ?? "pixel-1"),
      role: (String(r.role) === "owner" ? "owner" : "member") as GroupRole,
      lastSeenAt: new Date(String(r.last_seen_at)).toISOString(),
      joinedAt: new Date(String(r.joined_at)).toISOString(),
    }));
  }

  async isGroupMember(groupId: string, userId: string): Promise<boolean> {
    const res = await this.pool.query(
      `SELECT 1 FROM group_members WHERE group_id = $1 AND user_id = $2 LIMIT 1`,
      [groupId, userId]
    );
    return res.rows.length > 0;
  }

  async addGroupMember(groupId: string, userId: string, role: GroupRole = "member"): Promise<boolean> {
    const res = await this.pool.query(
      `INSERT INTO group_members (group_id, user_id, role) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
      [groupId, userId, role]
    );
    return (res.rowCount ?? 0) > 0;
  }

  async removeGroupMember(groupId: string, userId: string): Promise<boolean> {
    const res = await this.pool.query(
      `DELETE FROM group_members WHERE group_id = $1 AND user_id = $2`,
      [groupId, userId]
    );
    return (res.rowCount ?? 0) > 0;
  }

  private mapGroupInvitation(r: Record<string, unknown>): GroupInvitationRecord {
    return {
      id: String(r.id),
      groupId: String(r.group_id),
      senderId: String(r.sender_id),
      receiverId: String(r.receiver_id),
      status: String(r.status) as GroupInviteStatus,
      createdAt: new Date(String(r.created_at)).toISOString(),
      updatedAt: new Date(String(r.updated_at)).toISOString(),
    };
  }

  async getPendingGroupInvitation(groupId: string, receiverId: string): Promise<GroupInvitationRecord | null> {
    const res = await this.pool.query(
      `SELECT * FROM group_invitations WHERE group_id = $1 AND receiver_id = $2 AND status = 'pending' LIMIT 1`,
      [groupId, receiverId]
    );
    return res.rows[0] ? this.mapGroupInvitation(res.rows[0]) : null;
  }

  async getGroupInvitationById(id: string): Promise<GroupInvitationRecord | null> {
    const res = await this.pool.query(`SELECT * FROM group_invitations WHERE id = $1`, [id]);
    return res.rows[0] ? this.mapGroupInvitation(res.rows[0]) : null;
  }

  async createGroupInvitation(groupId: string, senderId: string, receiverId: string): Promise<GroupInvitationRecord> {
    const id = randomUUID();
    const res = await this.pool.query(
      `INSERT INTO group_invitations (id, group_id, sender_id, receiver_id, status)
       VALUES ($1, $2, $3, $4, 'pending') RETURNING *`,
      [id, groupId, senderId, receiverId]
    );
    return this.mapGroupInvitation(res.rows[0]);
  }

  async listIncomingGroupInvitations(userId: string): Promise<GroupInvitationViewRecord[]> {
    const res = await this.pool.query(
      `SELECT gi.id, gi.group_id, gi.created_at,
              g.name AS group_name, g.icon_key AS group_icon_key, g.visibility AS group_visibility,
              su.id AS sender_user_id, su.display_name AS sender_display_name,
              ru.id AS receiver_user_id, ru.player_id AS receiver_player_id, ru.display_name AS receiver_display_name, ru.avatar_key AS receiver_avatar_key
       FROM group_invitations gi
       JOIN groups g ON g.id = gi.group_id
       JOIN users su ON su.id = gi.sender_id
       JOIN users ru ON ru.id = gi.receiver_id
       WHERE gi.receiver_id = $1 AND gi.status = 'pending' AND su.is_disabled = FALSE
       ORDER BY gi.created_at DESC`,
      [userId]
    );
    return res.rows.map((r) => ({
      id: String(r.id),
      groupId: String(r.group_id),
      groupName: String(r.group_name),
      groupIconKey: String(r.group_icon_key ?? "shield"),
      groupVisibility: (String(r.group_visibility) === "private" ? "private" : "public") as GroupVisibility,
      senderUserId: String(r.sender_user_id),
      senderDisplayName: String(r.sender_display_name),
      receiverUserId: String(r.receiver_user_id),
      receiverPlayerId: String(r.receiver_player_id ?? ""),
      receiverDisplayName: String(r.receiver_display_name),
      receiverAvatarKey: String(r.receiver_avatar_key ?? "pixel-1"),
      createdAt: new Date(String(r.created_at)).toISOString(),
    }));
  }

  async listGroupPendingInvitations(groupId: string): Promise<GroupInvitationViewRecord[]> {
    const res = await this.pool.query(
      `SELECT gi.id, gi.group_id, gi.created_at,
              g.name AS group_name, g.icon_key AS group_icon_key, g.visibility AS group_visibility,
              su.id AS sender_user_id, su.display_name AS sender_display_name,
              ru.id AS receiver_user_id, ru.player_id AS receiver_player_id, ru.display_name AS receiver_display_name, ru.avatar_key AS receiver_avatar_key
       FROM group_invitations gi
       JOIN groups g ON g.id = gi.group_id
       JOIN users su ON su.id = gi.sender_id
       JOIN users ru ON ru.id = gi.receiver_id
       WHERE gi.group_id = $1 AND gi.status = 'pending' AND ru.is_disabled = FALSE
       ORDER BY gi.created_at DESC`,
      [groupId]
    );
    return res.rows.map((r) => ({
      id: String(r.id),
      groupId: String(r.group_id),
      groupName: String(r.group_name),
      groupIconKey: String(r.group_icon_key ?? "shield"),
      groupVisibility: (String(r.group_visibility) === "private" ? "private" : "public") as GroupVisibility,
      senderUserId: String(r.sender_user_id),
      senderDisplayName: String(r.sender_display_name),
      receiverUserId: String(r.receiver_user_id),
      receiverPlayerId: String(r.receiver_player_id ?? ""),
      receiverDisplayName: String(r.receiver_display_name),
      receiverAvatarKey: String(r.receiver_avatar_key ?? "pixel-1"),
      createdAt: new Date(String(r.created_at)).toISOString(),
    }));
  }

  async acceptGroupInvitation(id: string, receiverId: string): Promise<boolean> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const upd = await client.query(
        `UPDATE group_invitations SET status = 'accepted', updated_at = NOW()
         WHERE id = $1 AND receiver_id = $2 AND status = 'pending'
         RETURNING group_id`,
        [id, receiverId]
      );
      if (upd.rows.length === 0) {
        await client.query("ROLLBACK");
        return false;
      }
      const groupId = String(upd.rows[0].group_id);
      await client.query(
        `INSERT INTO group_members (group_id, user_id, role) VALUES ($1, $2, 'member') ON CONFLICT DO NOTHING`,
        [groupId, receiverId]
      );
      await client.query("COMMIT");
      return true;
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  }

  async declineGroupInvitation(id: string, receiverId: string): Promise<boolean> {
    const res = await this.pool.query(
      `UPDATE group_invitations SET status = 'declined', updated_at = NOW()
       WHERE id = $1 AND receiver_id = $2 AND status = 'pending'`,
      [id, receiverId]
    );
    return (res.rowCount ?? 0) > 0;
  }

  async cancelGroupInvitation(id: string, groupId: string): Promise<boolean> {
    const res = await this.pool.query(
      `UPDATE group_invitations SET status = 'cancelled', updated_at = NOW()
       WHERE id = $1 AND group_id = $2 AND status = 'pending'`,
      [id, groupId]
    );
    return (res.rowCount ?? 0) > 0;
  }

  private mapGroupJoinRequest(r: Record<string, unknown>): GroupJoinRequestRecord {
    return {
      id: String(r.id),
      groupId: String(r.group_id),
      userId: String(r.user_id),
      status: String(r.status) as GroupInviteStatus,
      createdAt: new Date(String(r.created_at)).toISOString(),
      updatedAt: new Date(String(r.updated_at)).toISOString(),
    };
  }

  async getPendingGroupJoinRequest(groupId: string, userId: string): Promise<GroupJoinRequestRecord | null> {
    const res = await this.pool.query(
      `SELECT * FROM group_join_requests WHERE group_id = $1 AND user_id = $2 AND status = 'pending' LIMIT 1`,
      [groupId, userId]
    );
    return res.rows[0] ? this.mapGroupJoinRequest(res.rows[0]) : null;
  }

  async getGroupJoinRequestById(id: string): Promise<GroupJoinRequestRecord | null> {
    const res = await this.pool.query(`SELECT * FROM group_join_requests WHERE id = $1`, [id]);
    return res.rows[0] ? this.mapGroupJoinRequest(res.rows[0]) : null;
  }

  async createGroupJoinRequest(groupId: string, userId: string): Promise<GroupJoinRequestRecord> {
    const id = randomUUID();
    const res = await this.pool.query(
      `INSERT INTO group_join_requests (id, group_id, user_id, status)
       VALUES ($1, $2, $3, 'pending') RETURNING *`,
      [id, groupId, userId]
    );
    return this.mapGroupJoinRequest(res.rows[0]);
  }

  async listGroupJoinRequests(groupId: string): Promise<GroupJoinRequestViewRecord[]> {
    const res = await this.pool.query(
      `SELECT gj.id, gj.group_id, gj.created_at, u.id AS user_id, u.player_id, u.display_name, u.avatar_key, u.last_seen_at
       FROM group_join_requests gj
       JOIN users u ON u.id = gj.user_id
       WHERE gj.group_id = $1 AND gj.status = 'pending' AND u.is_disabled = FALSE
       ORDER BY gj.created_at DESC`,
      [groupId]
    );
    return res.rows.map((r) => ({
      id: String(r.id),
      groupId: String(r.group_id),
      userId: String(r.user_id),
      playerId: String(r.player_id ?? ""),
      displayName: String(r.display_name),
      avatarKey: String(r.avatar_key ?? "pixel-1"),
      lastSeenAt: new Date(String(r.last_seen_at)).toISOString(),
      createdAt: new Date(String(r.created_at)).toISOString(),
    }));
  }

  async listUserPendingGroupJoinRequestIds(userId: string): Promise<string[]> {
    const res = await this.pool.query(
      `SELECT group_id FROM group_join_requests WHERE user_id = $1 AND status = 'pending'`,
      [userId]
    );
    return res.rows.map((r) => String(r.group_id));
  }

  async acceptGroupJoinRequest(id: string, groupId: string): Promise<boolean> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const upd = await client.query(
        `UPDATE group_join_requests SET status = 'accepted', updated_at = NOW()
         WHERE id = $1 AND group_id = $2 AND status = 'pending'
         RETURNING user_id`,
        [id, groupId]
      );
      if (upd.rows.length === 0) {
        await client.query("ROLLBACK");
        return false;
      }
      const userId = String(upd.rows[0].user_id);
      await client.query(
        `INSERT INTO group_members (group_id, user_id, role) VALUES ($1, $2, 'member') ON CONFLICT DO NOTHING`,
        [groupId, userId]
      );
      await client.query("COMMIT");
      return true;
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  }

  async declineGroupJoinRequest(id: string, groupId: string): Promise<boolean> {
    const res = await this.pool.query(
      `UPDATE group_join_requests SET status = 'declined', updated_at = NOW()
       WHERE id = $1 AND group_id = $2 AND status = 'pending'`,
      [id, groupId]
    );
    return (res.rowCount ?? 0) > 0;
  }

  private async getMessageReactionsMap(
    messageIds: string[],
    viewerId: string
  ): Promise<Map<string, GroupMessageReactionSummary[]>> {
    const map = new Map<string, GroupMessageReactionSummary[]>();
    if (messageIds.length === 0) return map;
    const res = await this.pool.query(
      `SELECT message_id, emoji, COUNT(*)::int AS cnt, BOOL_OR(user_id = $2) AS reacted_by_me
       FROM group_message_reactions
       WHERE message_id = ANY($1::text[])
       GROUP BY message_id, emoji
       ORDER BY MIN(created_at) ASC`,
      [messageIds, viewerId]
    );
    for (const r of res.rows) {
      const mid = String(r.message_id);
      const list = map.get(mid) ?? [];
      list.push({
        emoji: String(r.emoji),
        count: Number(r.cnt),
        reactedByMe: Boolean(r.reacted_by_me),
      });
      map.set(mid, list);
    }
    return map;
  }

  private mapGroupMessageRow(
    r: Record<string, unknown>,
    reactions: GroupMessageReactionSummary[]
  ): GroupMessageViewRecord {
    const replyId = r.reply_id ? String(r.reply_id) : null;
    const replyDeleted = Boolean(r.reply_deleted_at);
    return {
      id: String(r.id),
      groupId: String(r.group_id),
      senderId: String(r.sender_id),
      senderPlayerId: String(r.sender_player_id ?? ""),
      senderDisplayName: String(r.sender_display_name),
      senderAvatarKey: String(r.sender_avatar_key ?? "pixel-1"),
      senderRole: (String(r.sender_role) === "owner" ? "owner" : "member") as GroupRole,
      content: String(r.content),
      replyTo: replyId
        ? {
            id: replyId,
            senderId: String(r.reply_sender_id ?? ""),
            senderDisplayName: String(r.reply_sender_name ?? "Player"),
            content: replyDeleted ? "Message deleted" : String(r.reply_content ?? ""),
            deleted: replyDeleted,
          }
        : null,
      reactions,
      editedAt: r.edited_at ? new Date(String(r.edited_at)).toISOString() : null,
      deletedAt: r.deleted_at ? new Date(String(r.deleted_at)).toISOString() : null,
      createdAt: new Date(String(r.created_at)).toISOString(),
    };
  }

  async listGroupMessages(opts: {
    groupId: string;
    viewerId: string;
    limit?: number;
    before?: string;
  }): Promise<{ messages: GroupMessageViewRecord[]; hasMore: boolean }> {
    const limit = Math.min(Math.max(opts.limit ?? 40, 1), 100);
    const params: unknown[] = [opts.groupId, limit + 1];
    let beforeClause = "";
    if (opts.before) {
      beforeClause = `AND m.created_at < $3`;
      params.push(opts.before);
    }
    const res = await this.pool.query(
      `SELECT m.id, m.group_id, m.sender_id, m.content, m.edited_at, m.deleted_at, m.created_at,
              u.player_id AS sender_player_id, u.display_name AS sender_display_name, u.avatar_key AS sender_avatar_key,
              COALESCE(gm.role, 'member') AS sender_role,
              rm.id AS reply_id, rm.sender_id AS reply_sender_id, rm.content AS reply_content, rm.deleted_at AS reply_deleted_at,
              ru.display_name AS reply_sender_name
       FROM group_messages m
       JOIN users u ON u.id = m.sender_id
       LEFT JOIN group_members gm ON gm.group_id = m.group_id AND gm.user_id = m.sender_id
       LEFT JOIN group_messages rm ON rm.id = m.reply_to_id
       LEFT JOIN users ru ON ru.id = rm.sender_id
       WHERE m.group_id = $1 AND m.deleted_at IS NULL ${beforeClause}
       ORDER BY m.created_at DESC
       LIMIT $2`,
      params
    );
    const hasMore = res.rows.length > limit;
    const slice = res.rows.slice(0, limit).reverse();
    const ids = slice.map((r) => String(r.id));
    const reactMap = await this.getMessageReactionsMap(ids, opts.viewerId);
    return {
      messages: slice.map((r) => this.mapGroupMessageRow(r, reactMap.get(String(r.id)) ?? [])),
      hasMore,
    };
  }

  async getGroupMessageById(messageId: string, viewerId: string): Promise<GroupMessageViewRecord | null> {
    const res = await this.pool.query(
      `SELECT m.id, m.group_id, m.sender_id, m.content, m.edited_at, m.deleted_at, m.created_at,
              u.player_id AS sender_player_id, u.display_name AS sender_display_name, u.avatar_key AS sender_avatar_key,
              COALESCE(gm.role, 'member') AS sender_role,
              rm.id AS reply_id, rm.sender_id AS reply_sender_id, rm.content AS reply_content, rm.deleted_at AS reply_deleted_at,
              ru.display_name AS reply_sender_name
       FROM group_messages m
       JOIN users u ON u.id = m.sender_id
       LEFT JOIN group_members gm ON gm.group_id = m.group_id AND gm.user_id = m.sender_id
       LEFT JOIN group_messages rm ON rm.id = m.reply_to_id
       LEFT JOIN users ru ON ru.id = rm.sender_id
       WHERE m.id = $1 AND m.deleted_at IS NULL`,
      [messageId]
    );
    if (!res.rows[0]) return null;
    const reactMap = await this.getMessageReactionsMap([messageId], viewerId);
    return this.mapGroupMessageRow(res.rows[0], reactMap.get(messageId) ?? []);
  }

  async createGroupMessage(input: {
    groupId: string;
    senderId: string;
    content: string;
    replyToId?: string | null;
  }): Promise<GroupMessageViewRecord> {
    const id = randomUUID();
    await this.pool.query(
      `INSERT INTO group_messages (id, group_id, sender_id, content, reply_to_id)
       VALUES ($1, $2, $3, $4, $5)`,
      [id, input.groupId, input.senderId, input.content, input.replyToId ?? null]
    );
    const created = await this.getGroupMessageById(id, input.senderId);
    if (!created) throw new Error("Failed to load created group message");
    return created;
  }

  async editGroupMessage(
    messageId: string,
    senderId: string,
    content: string
  ): Promise<GroupMessageViewRecord | null> {
    const res = await this.pool.query(
      `UPDATE group_messages SET content = $3, edited_at = NOW()
       WHERE id = $1 AND sender_id = $2 AND deleted_at IS NULL
       RETURNING id`,
      [messageId, senderId, content]
    );
    if (res.rows.length === 0) return null;
    return this.getGroupMessageById(messageId, senderId);
  }

  async deleteGroupMessage(messageId: string, actorId: string, isOwner: boolean): Promise<boolean> {
    const res = isOwner
      ? await this.pool.query(
          `UPDATE group_messages SET deleted_at = NOW() WHERE id = $1 AND deleted_at IS NULL`,
          [messageId]
        )
      : await this.pool.query(
          `UPDATE group_messages SET deleted_at = NOW() WHERE id = $1 AND sender_id = $2 AND deleted_at IS NULL`,
          [messageId, actorId]
        );
    return (res.rowCount ?? 0) > 0;
  }

  async toggleGroupMessageReaction(
    messageId: string,
    userId: string,
    emoji: string
  ): Promise<GroupMessageReactionSummary[] | null> {
    const msg = await this.pool.query(
      `SELECT id FROM group_messages WHERE id = $1 AND deleted_at IS NULL`,
      [messageId]
    );
    if (msg.rows.length === 0) return null;
    const existing = await this.pool.query(
      `SELECT 1 FROM group_message_reactions WHERE message_id = $1 AND user_id = $2 AND emoji = $3`,
      [messageId, userId, emoji]
    );
    if (existing.rows.length > 0) {
      await this.pool.query(
        `DELETE FROM group_message_reactions WHERE message_id = $1 AND user_id = $2 AND emoji = $3`,
        [messageId, userId, emoji]
      );
    } else {
      await this.pool.query(
        `INSERT INTO group_message_reactions (message_id, user_id, emoji) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
        [messageId, userId, emoji]
      );
    }
    const reactMap = await this.getMessageReactionsMap([messageId], userId);
    return reactMap.get(messageId) ?? [];
  }

  private mapGameServer(r: Record<string, unknown>): GameServerRecord {
    const vis = String(r.visibility);
    return {
      id: String(r.id),
      name: String(r.name),
      description: String(r.description ?? ""),
      gameId: String(r.game_id),
      iconKey: String(r.icon_key ?? "shield"),
      visibility: (vis === "private" || vis === "friends_only" ? vis : "public") as ServerVisibility,
      maxPlayers: Number(r.max_players ?? 16),
      region: String(r.region ?? "Global"),
      passwordHash: r.password_hash ? String(r.password_hash) : null,
      inviteCode: String(r.invite_code),
      activeRoomCode: r.active_room_code ? String(r.active_room_code) : null,
      ownerId: String(r.owner_id),
      createdAt: new Date(String(r.created_at)).toISOString(),
      updatedAt: new Date(String(r.updated_at)).toISOString(),
    };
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
    const id = randomUUID();
    const inviteCode = randomBytes(6).toString("hex");
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const res = await client.query(
        `INSERT INTO game_servers (id, name, description, game_id, icon_key, visibility, max_players, region, password_hash, invite_code, owner_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) RETURNING *`,
        [
          id,
          input.name,
          input.description,
          input.gameId,
          input.iconKey,
          input.visibility,
          input.maxPlayers,
          input.region,
          input.passwordHash,
          inviteCode,
          input.ownerId,
        ]
      );
      await client.query(
        `INSERT INTO server_members (server_id, user_id, role) VALUES ($1, $2, 'owner')`,
        [id, input.ownerId]
      );
      await client.query("COMMIT");
      return this.mapGameServer(res.rows[0]);
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  }

  async getGameServerById(serverId: string): Promise<GameServerRecord | null> {
    const res = await this.pool.query(`SELECT * FROM game_servers WHERE id = $1`, [serverId]);
    return res.rows[0] ? this.mapGameServer(res.rows[0]) : null;
  }

  async updateGameServer(
    serverId: string,
    patch: Partial<
      Pick<GameServerRecord, "name" | "description" | "gameId" | "iconKey" | "visibility" | "maxPlayers" | "region" | "passwordHash" | "activeRoomCode">
    >
  ): Promise<GameServerRecord | null> {
    const current = await this.getGameServerById(serverId);
    if (!current) return null;
    const m = { ...current, ...patch };
    const res = await this.pool.query(
      `UPDATE game_servers
       SET name=$2, description=$3, game_id=$4, icon_key=$5, visibility=$6, max_players=$7, region=$8, password_hash=$9, active_room_code=$10, updated_at=NOW()
       WHERE id=$1 RETURNING *`,
      [serverId, m.name, m.description, m.gameId, m.iconKey, m.visibility, m.maxPlayers, m.region, m.passwordHash, m.activeRoomCode]
    );
    return res.rows[0] ? this.mapGameServer(res.rows[0]) : null;
  }

  async deleteGameServer(serverId: string): Promise<boolean> {
    const res = await this.pool.query(`DELETE FROM game_servers WHERE id = $1`, [serverId]);
    return (res.rowCount ?? 0) > 0;
  }

  async listAllGameServers(): Promise<GameServerRecord[]> {
    const res = await this.pool.query(`SELECT * FROM game_servers ORDER BY created_at DESC LIMIT 100`);
    return res.rows.map((r) => this.mapGameServer(r));
  }

  async listGameServersForUser(userId: string): Promise<GameServerRecord[]> {
    const res = await this.pool.query(
      `SELECT gs.*
       FROM game_servers gs
       JOIN server_members sm ON sm.server_id = gs.id
       WHERE sm.user_id = $1
       ORDER BY gs.updated_at DESC, gs.name ASC`,
      [userId]
    );
    return res.rows.map((r) => this.mapGameServer(r));
  }

  async listGameServerMembers(serverId: string): Promise<GameServerMemberViewRecord[]> {
    const res = await this.pool.query(
      `SELECT u.id AS user_id, u.player_id, u.display_name, u.avatar_key, u.last_seen_at, sm.role, sm.joined_at
       FROM server_members sm
       JOIN users u ON u.id = sm.user_id
       WHERE sm.server_id = $1 AND u.is_disabled = FALSE
       ORDER BY CASE WHEN sm.role = 'owner' THEN 0 ELSE 1 END, u.display_name ASC`,
      [serverId]
    );
    return res.rows.map((r) => ({
      userId: String(r.user_id),
      playerId: String(r.player_id ?? ""),
      displayName: String(r.display_name),
      avatarKey: String(r.avatar_key ?? "pixel-1"),
      role: (String(r.role) === "owner" ? "owner" : "member") as GroupRole,
      lastSeenAt: new Date(String(r.last_seen_at)).toISOString(),
      joinedAt: new Date(String(r.joined_at)).toISOString(),
    }));
  }

  async isGameServerMember(serverId: string, userId: string): Promise<boolean> {
    const res = await this.pool.query(
      `SELECT 1 FROM server_members WHERE server_id = $1 AND user_id = $2 LIMIT 1`,
      [serverId, userId]
    );
    return res.rows.length > 0;
  }

  async addGameServerMember(serverId: string, userId: string, role: GroupRole = "member"): Promise<boolean> {
    const res = await this.pool.query(
      `INSERT INTO server_members (server_id, user_id, role) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
      [serverId, userId, role]
    );
    return (res.rowCount ?? 0) > 0;
  }

  async removeGameServerMember(serverId: string, userId: string): Promise<boolean> {
    const res = await this.pool.query(
      `DELETE FROM server_members WHERE server_id = $1 AND user_id = $2`,
      [serverId, userId]
    );
    return (res.rowCount ?? 0) > 0;
  }

  async touchGameServerActivity(serverId: string): Promise<void> {
    await this.pool.query(`UPDATE game_servers SET updated_at = NOW() WHERE id = $1`, [serverId]);
  }

  async pruneInactiveGameServers(cutoffIso: string): Promise<number> {
    const res = await this.pool.query(
      `DELETE FROM game_servers WHERE updated_at < $1`,
      [cutoffIso]
    );
    return res.rowCount ?? 0;
  }

  async listGameServerMessages(serverId: string, limit = 50): Promise<ServerMessageViewRecord[]> {
    const lim = Math.min(Math.max(limit, 1), 100);
    const res = await this.pool.query(
      `SELECT m.id, m.server_id, m.sender_id, m.content, m.created_at,
              u.display_name AS sender_display_name, u.avatar_key AS sender_avatar_key,
              COALESCE(sm.role, 'member') AS sender_role
       FROM server_messages m
       JOIN users u ON u.id = m.sender_id
       LEFT JOIN server_members sm ON sm.server_id = m.server_id AND sm.user_id = m.sender_id
       WHERE m.server_id = $1
       ORDER BY m.created_at DESC
       LIMIT $2`,
      [serverId, lim]
    );
    return res.rows.reverse().map((r) => ({
      id: String(r.id),
      serverId: String(r.server_id),
      senderId: String(r.sender_id),
      senderDisplayName: String(r.sender_display_name),
      senderAvatarKey: String(r.sender_avatar_key ?? "pixel-1"),
      senderRole: (String(r.sender_role) === "owner" ? "owner" : "member") as GroupRole,
      content: String(r.content),
      createdAt: new Date(String(r.created_at)).toISOString(),
    }));
  }

  async createGameServerMessage(
    serverId: string,
    senderId: string,
    content: string
  ): Promise<ServerMessageViewRecord> {
    const id = randomUUID();
    await this.pool.query(
      `INSERT INTO server_messages (id, server_id, sender_id, content) VALUES ($1, $2, $3, $4)`,
      [id, serverId, senderId, content]
    );
    await this.touchGameServerActivity(serverId);
    const res = await this.pool.query(
      `SELECT m.id, m.server_id, m.sender_id, m.content, m.created_at,
              u.display_name AS sender_display_name, u.avatar_key AS sender_avatar_key,
              COALESCE(sm.role, 'member') AS sender_role
       FROM server_messages m
       JOIN users u ON u.id = m.sender_id
       LEFT JOIN server_members sm ON sm.server_id = m.server_id AND sm.user_id = m.sender_id
       WHERE m.id = $1`,
      [id]
    );
    const r = res.rows[0];
    return {
      id: String(r.id),
      serverId: String(r.server_id),
      senderId: String(r.sender_id),
      senderDisplayName: String(r.sender_display_name),
      senderAvatarKey: String(r.sender_avatar_key ?? "pixel-1"),
      senderRole: (String(r.sender_role) === "owner" ? "owner" : "member") as GroupRole,
      content: String(r.content),
      createdAt: new Date(String(r.created_at)).toISOString(),
    };
  }

  private mapVoiceChannel(r: Record<string, unknown>): VoiceChannelRecord {
    return {
      id: String(r.id),
      name: String(r.name),
      description: String(r.description ?? ""),
      iconKey: String(r.icon_key ?? "mic"),
      visibility: (String(r.visibility) === "private" ? "private" : "public") as VoiceChannelVisibility,
      maxParticipants: Number(r.max_participants ?? 8),
      inviteCode: String(r.invite_code),
      ownerId: String(r.owner_id),
      createdAt: new Date(String(r.created_at)).toISOString(),
      updatedAt: new Date(String(r.updated_at)).toISOString(),
    };
  }

  async createVoiceChannel(input: {
    name: string;
    description: string;
    iconKey: string;
    visibility: VoiceChannelVisibility;
    maxParticipants: number;
    ownerId: string;
  }): Promise<VoiceChannelRecord> {
    const id = randomUUID();
    const inviteCode = randomBytes(6).toString("hex");
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const res = await client.query(
        `INSERT INTO voice_channels (id, name, description, icon_key, visibility, max_participants, invite_code, owner_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
        [id, input.name, input.description, input.iconKey, input.visibility, input.maxParticipants, inviteCode, input.ownerId]
      );
      await client.query(
        `INSERT INTO voice_channel_members (channel_id, user_id, role) VALUES ($1, $2, 'owner')`,
        [id, input.ownerId]
      );
      await client.query("COMMIT");
      return this.mapVoiceChannel(res.rows[0]);
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  }

  async getVoiceChannelById(channelId: string): Promise<VoiceChannelRecord | null> {
    const res = await this.pool.query(`SELECT * FROM voice_channels WHERE id = $1`, [channelId]);
    return res.rows[0] ? this.mapVoiceChannel(res.rows[0]) : null;
  }

  async getVoiceChannelByInviteCode(inviteCode: string): Promise<VoiceChannelRecord | null> {
    const res = await this.pool.query(`SELECT * FROM voice_channels WHERE invite_code = $1`, [inviteCode.trim()]);
    return res.rows[0] ? this.mapVoiceChannel(res.rows[0]) : null;
  }

  async updateVoiceChannel(
    channelId: string,
    patch: Partial<Pick<VoiceChannelRecord, "name" | "description" | "iconKey" | "visibility" | "maxParticipants">>
  ): Promise<VoiceChannelRecord | null> {
    const current = await this.getVoiceChannelById(channelId);
    if (!current) return null;
    const merged = { ...current, ...patch };
    const res = await this.pool.query(
      `UPDATE voice_channels
       SET name=$2, description=$3, icon_key=$4, visibility=$5, max_participants=$6, updated_at=NOW()
       WHERE id=$1 RETURNING *`,
      [channelId, merged.name, merged.description, merged.iconKey, merged.visibility, merged.maxParticipants]
    );
    return res.rows[0] ? this.mapVoiceChannel(res.rows[0]) : null;
  }

  async deleteVoiceChannel(channelId: string): Promise<boolean> {
    const res = await this.pool.query(`DELETE FROM voice_channels WHERE id = $1`, [channelId]);
    return (res.rowCount ?? 0) > 0;
  }

  async listAllVoiceChannels(): Promise<VoiceChannelRecord[]> {
    const res = await this.pool.query(`SELECT * FROM voice_channels ORDER BY created_at DESC`);
    return res.rows.map((r) => this.mapVoiceChannel(r));
  }

  async listVoiceChannelsForUser(userId: string): Promise<VoiceChannelRecord[]> {
    const res = await this.pool.query(
      `SELECT vc.* FROM voice_channels vc
       JOIN voice_channel_members vcm ON vcm.channel_id = vc.id
       WHERE vcm.user_id = $1
       ORDER BY vc.created_at DESC`,
      [userId]
    );
    return res.rows.map((r) => this.mapVoiceChannel(r));
  }

  async isVoiceChannelMember(channelId: string, userId: string): Promise<boolean> {
    const res = await this.pool.query(
      `SELECT 1 FROM voice_channel_members WHERE channel_id = $1 AND user_id = $2 LIMIT 1`,
      [channelId, userId]
    );
    return res.rows.length > 0;
  }

  async addVoiceChannelMember(channelId: string, userId: string, role: GroupRole = "member"): Promise<boolean> {
    const res = await this.pool.query(
      `INSERT INTO voice_channel_members (channel_id, user_id, role) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
      [channelId, userId, role]
    );
    return (res.rowCount ?? 0) > 0;
  }

  async removeVoiceChannelMember(channelId: string, userId: string): Promise<boolean> {
    const res = await this.pool.query(
      `DELETE FROM voice_channel_members WHERE channel_id = $1 AND user_id = $2`,
      [channelId, userId]
    );
    return (res.rowCount ?? 0) > 0;
  }

  async listVoiceChannelMembers(channelId: string): Promise<GroupMemberViewRecord[]> {
    const res = await this.pool.query(
      `SELECT u.id AS user_id, u.player_id, u.display_name, u.avatar_key, vcm.role, u.last_seen_at, vcm.joined_at
       FROM voice_channel_members vcm
       JOIN users u ON u.id = vcm.user_id
       WHERE vcm.channel_id = $1 AND u.is_disabled = FALSE
       ORDER BY (CASE WHEN vcm.role = 'owner' THEN 0 ELSE 1 END), u.display_name ASC`,
      [channelId]
    );
    return res.rows.map((r) => ({
      userId: String(r.user_id),
      playerId: String(r.player_id),
      displayName: String(r.display_name),
      avatarKey: String(r.avatar_key ?? "pixel-1"),
      role: (String(r.role) === "owner" ? "owner" : "member") as GroupRole,
      lastSeenAt: new Date(String(r.last_seen_at)).toISOString(),
      joinedAt: new Date(String(r.joined_at)).toISOString(),
    }));
  }

  async touchVoiceChannelActivity(channelId: string): Promise<void> {
    await this.pool.query(`UPDATE voice_channels SET updated_at = NOW() WHERE id = $1`, [channelId]);
  }

  async pruneInactiveVoiceChannels(cutoffIso: string, activeChannelIds: string[]): Promise<number> {
    if (activeChannelIds.length === 0) {
      const res = await this.pool.query(
        `DELETE FROM voice_channels WHERE updated_at < $1`,
        [cutoffIso]
      );
      return res.rowCount ?? 0;
    }
    const res = await this.pool.query(
      `DELETE FROM voice_channels WHERE updated_at < $1 AND NOT (id = ANY($2::text[]))`,
      [cutoffIso, activeChannelIds]
    );
    return res.rowCount ?? 0;
  }

  private mapServerChannel(r: Record<string, unknown>): ServerChannelRecord {
    return {
      id: String(r.id),
      serverId: String(r.server_id),
      name: String(r.name),
      description: String(r.description ?? ""),
      type: (String(r.type) === "text" ? "text" : "voice") as ServerChannelType,
      category: String(r.category ?? "VOICE CHANNELS"),
      position: Number(r.position ?? 0),
      maxParticipants: Number(r.max_participants ?? 16),
      createdAt: new Date(String(r.created_at)).toISOString(),
    };
  }

  async listServerChannels(serverId: string): Promise<ServerChannelRecord[]> {
    const res = await this.pool.query(
      `SELECT * FROM server_channels WHERE server_id = $1 ORDER BY position ASC, created_at ASC`,
      [serverId]
    );
    return res.rows.map((r) => this.mapServerChannel(r));
  }

  async getServerChannelById(channelId: string): Promise<ServerChannelRecord | null> {
    const res = await this.pool.query(`SELECT * FROM server_channels WHERE id = $1`, [channelId]);
    return res.rows[0] ? this.mapServerChannel(res.rows[0]) : null;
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
    const id = randomUUID();
    const res = await this.pool.query(
      `INSERT INTO server_channels (id, server_id, name, description, type, category, position, max_participants)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
      [
        id,
        input.serverId,
        input.name,
        input.description,
        input.type,
        input.category,
        input.position,
        input.maxParticipants ?? 16,
      ]
    );
    return this.mapServerChannel(res.rows[0]);
  }

  async updateServerChannel(
    channelId: string,
    patch: Partial<Pick<ServerChannelRecord, "name" | "description" | "maxParticipants">>
  ): Promise<ServerChannelRecord | null> {
    const current = await this.getServerChannelById(channelId);
    if (!current) return null;
    const merged = { ...current, ...patch };
    const res = await this.pool.query(
      `UPDATE server_channels SET name=$2, description=$3, max_participants=$4 WHERE id=$1 RETURNING *`,
      [channelId, merged.name, merged.description, merged.maxParticipants]
    );
    return res.rows[0] ? this.mapServerChannel(res.rows[0]) : null;
  }

  async deleteServerChannel(channelId: string): Promise<boolean> {
    const res = await this.pool.query(`DELETE FROM server_channels WHERE id = $1`, [channelId]);
    return (res.rowCount ?? 0) > 0;
  }

  async listServerChannelMessages(channelId: string, limit = 50): Promise<ServerChannelMessageViewRecord[]> {
    const lim = Math.min(Math.max(limit, 1), 100);
    const res = await this.pool.query(
      `SELECT m.id, m.channel_id, m.server_id, m.sender_id, m.content, m.created_at,
              u.display_name AS sender_display_name, u.avatar_key AS sender_avatar_key,
              COALESCE(sm.role, 'member') AS sender_role
       FROM server_channel_messages m
       JOIN users u ON u.id = m.sender_id
       LEFT JOIN server_members sm ON sm.server_id = m.server_id AND sm.user_id = m.sender_id
       WHERE m.channel_id = $1
       ORDER BY m.created_at DESC
       LIMIT $2`,
      [channelId, lim]
    );
    return res.rows.reverse().map((r) => ({
      id: String(r.id),
      channelId: String(r.channel_id),
      serverId: String(r.server_id),
      senderId: String(r.sender_id),
      senderDisplayName: String(r.sender_display_name),
      senderAvatarKey: String(r.sender_avatar_key ?? "pixel-1"),
      senderRole: (String(r.sender_role) === "owner" ? "owner" : "member") as GroupRole,
      content: String(r.content),
      createdAt: new Date(String(r.created_at)).toISOString(),
    }));
  }

  async createServerChannelMessage(
    channelId: string,
    serverId: string,
    senderId: string,
    content: string
  ): Promise<ServerChannelMessageViewRecord> {
    const id = randomUUID();
    await this.pool.query(
      `INSERT INTO server_channel_messages (id, channel_id, server_id, sender_id, content) VALUES ($1, $2, $3, $4, $5)`,
      [id, channelId, serverId, senderId, content]
    );
    await this.touchGameServerActivity(serverId);
    const res = await this.pool.query(
      `SELECT m.id, m.channel_id, m.server_id, m.sender_id, m.content, m.created_at,
              u.display_name AS sender_display_name, u.avatar_key AS sender_avatar_key,
              COALESCE(sm.role, 'member') AS sender_role
       FROM server_channel_messages m
       JOIN users u ON u.id = m.sender_id
       LEFT JOIN server_members sm ON sm.server_id = m.server_id AND sm.user_id = m.sender_id
       WHERE m.id = $1`,
      [id]
    );
    const r = res.rows[0];
    return {
      id: String(r.id),
      channelId: String(r.channel_id),
      serverId: String(r.server_id),
      senderId: String(r.sender_id),
      senderDisplayName: String(r.sender_display_name),
      senderAvatarKey: String(r.sender_avatar_key ?? "pixel-1"),
      senderRole: (String(r.sender_role) === "owner" ? "owner" : "member") as GroupRole,
      content: String(r.content),
      createdAt: new Date(String(r.created_at)).toISOString(),
    };
  }

  // Direct Messages, Blocks & Reports
  async blockUser(blockerId: string, blockedId: string): Promise<void> {
    if (blockerId === blockedId) return;
    await this.pool.query(
      `INSERT INTO user_blocks (blocker_id, blocked_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
      [blockerId, blockedId]
    );
  }

  async unblockUser(blockerId: string, blockedId: string): Promise<boolean> {
    const res = await this.pool.query(
      `DELETE FROM user_blocks WHERE blocker_id = $1 AND blocked_id = $2`,
      [blockerId, blockedId]
    );
    return (res.rowCount ?? 0) > 0;
  }

  async isBlockedEitherWay(userA: string, userB: string): Promise<boolean> {
    const res = await this.pool.query(
      `SELECT 1 FROM user_blocks
       WHERE (blocker_id = $1 AND blocked_id = $2)
          OR (blocker_id = $2 AND blocked_id = $1)
       LIMIT 1`,
      [userA, userB]
    );
    return res.rows.length > 0;
  }

  async getBlockStatus(viewerId: string, peerId: string): Promise<{ blockedByMe: boolean; blockedMe: boolean }> {
    const res = await this.pool.query(
      `SELECT blocker_id, blocked_id FROM user_blocks
       WHERE (blocker_id = $1 AND blocked_id = $2)
          OR (blocker_id = $2 AND blocked_id = $1)`,
      [viewerId, peerId]
    );
    let blockedByMe = false;
    let blockedMe = false;
    for (const r of res.rows) {
      if (String(r.blocker_id) === viewerId && String(r.blocked_id) === peerId) blockedByMe = true;
      if (String(r.blocker_id) === peerId && String(r.blocked_id) === viewerId) blockedMe = true;
    }
    return { blockedByMe, blockedMe };
  }

  async listBlockedUsers(blockerId: string): Promise<BlockedUserViewRecord[]> {
    const res = await this.pool.query(
      `SELECT u.id AS user_id, u.player_id, u.display_name, u.avatar_key, ub.created_at
       FROM user_blocks ub
       JOIN users u ON u.id = ub.blocked_id
       WHERE ub.blocker_id = $1
       ORDER BY ub.created_at DESC`,
      [blockerId]
    );
    return res.rows.map((r) => ({
      userId: String(r.user_id),
      playerId: String(r.player_id),
      displayName: String(r.display_name),
      avatarKey: String(r.avatar_key ?? "pixel-1"),
      blockedAt: new Date(String(r.created_at)).toISOString(),
    }));
  }

  private mapDmConversation(r: Record<string, unknown>): DmConversationRecord {
    return {
      id: String(r.id),
      userAId: String(r.user_a_id),
      userBId: String(r.user_b_id),
      userALastReadAt: new Date(String(r.user_a_last_read_at)).toISOString(),
      userBLastReadAt: new Date(String(r.user_b_last_read_at)).toISOString(),
      lastMessageAt: new Date(String(r.last_message_at)).toISOString(),
      createdAt: new Date(String(r.created_at)).toISOString(),
    };
  }

  async getOrCreateDmConversation(userA: string, userB: string): Promise<DmConversationRecord> {
    const [a, b] = userA < userB ? [userA, userB] : [userB, userA];
    const existing = await this.pool.query(
      `SELECT * FROM dm_conversations WHERE user_a_id = $1 AND user_b_id = $2`,
      [a, b]
    );
    if (existing.rows[0]) return this.mapDmConversation(existing.rows[0]);
    const id = randomUUID();
    const res = await this.pool.query(
      `INSERT INTO dm_conversations (id, user_a_id, user_b_id)
       VALUES ($1, $2, $3)
       ON CONFLICT (user_a_id, user_b_id) DO UPDATE SET user_a_id = dm_conversations.user_a_id
       RETURNING *`,
      [id, a, b]
    );
    return this.mapDmConversation(res.rows[0]);
  }

  async getDmConversationById(conversationId: string): Promise<DmConversationRecord | null> {
    const res = await this.pool.query(`SELECT * FROM dm_conversations WHERE id = $1`, [conversationId]);
    return res.rows[0] ? this.mapDmConversation(res.rows[0]) : null;
  }

  async listDmConversationsForUser(userId: string): Promise<DmConversationViewRecord[]> {
    const res = await this.pool.query(
      `SELECT c.*,
              CASE WHEN c.user_a_id = $1 THEN c.user_b_id ELSE c.user_a_id END AS peer_id,
              CASE WHEN c.user_a_id = $1 THEN c.user_a_last_read_at ELSE c.user_b_last_read_at END AS my_last_read_at,
              CASE WHEN c.user_a_id = $1 THEN c.user_b_last_read_at ELSE c.user_a_last_read_at END AS peer_last_read_at,
              u.player_id AS peer_player_id, u.display_name AS peer_display_name, u.avatar_key AS peer_avatar_key, u.last_seen_at AS peer_last_seen_at,
              lm.content AS last_content, lm.image_data AS last_image_data, lm.deleted_at AS last_deleted_at, lm.created_at AS last_msg_created_at,
              (SELECT COUNT(*)::int FROM dm_messages m2
               WHERE m2.conversation_id = c.id
                 AND m2.sender_id <> $1
                 AND m2.deleted_at IS NULL
                 AND m2.created_at > (CASE WHEN c.user_a_id = $1 THEN c.user_a_last_read_at ELSE c.user_b_last_read_at END)) AS unread_count,
              EXISTS(SELECT 1 FROM user_blocks b1 WHERE b1.blocker_id = $1 AND b1.blocked_id = (CASE WHEN c.user_a_id = $1 THEN c.user_b_id ELSE c.user_a_id END)) AS blocked_by_me,
              EXISTS(SELECT 1 FROM user_blocks b2 WHERE b2.blocker_id = (CASE WHEN c.user_a_id = $1 THEN c.user_b_id ELSE c.user_a_id END) AND b2.blocked_id = $1) AS blocked_me
       FROM dm_conversations c
       JOIN users u ON u.id = (CASE WHEN c.user_a_id = $1 THEN c.user_b_id ELSE c.user_a_id END)
       LEFT JOIN LATERAL (
         SELECT content, image_data, deleted_at, created_at
         FROM dm_messages m
         WHERE m.conversation_id = c.id
         ORDER BY m.created_at DESC
         LIMIT 1
       ) lm ON TRUE
       WHERE (c.user_a_id = $1 OR c.user_b_id = $1) AND u.is_disabled = FALSE
       ORDER BY COALESCE(lm.created_at, c.last_message_at) DESC`,
      [userId]
    );
    return res.rows.map((r) => {
      let preview = "No messages yet";
      if (r.last_deleted_at) {
        preview = "Message deleted";
      } else if (r.last_content && String(r.last_content).trim()) {
        preview = String(r.last_content).slice(0, 80);
      } else if (r.last_image_data) {
        preview = "📷 Image attachment";
      }
      return {
        id: String(r.id),
        peerUserId: String(r.peer_id),
        peerPlayerId: String(r.peer_player_id),
        peerDisplayName: String(r.peer_display_name),
        peerAvatarKey: String(r.peer_avatar_key ?? "pixel-1"),
        peerLastSeenAt: new Date(String(r.peer_last_seen_at)).toISOString(),
        lastMessagePreview: preview,
        lastMessageAt: new Date(String(r.last_msg_created_at ?? r.last_message_at)).toISOString(),
        unreadCount: Number(r.unread_count ?? 0),
        peerLastReadAt: new Date(String(r.peer_last_read_at)).toISOString(),
        blockedByMe: Boolean(r.blocked_by_me),
        blockedMe: Boolean(r.blocked_me),
      };
    });
  }

  async countTotalDmUnread(userId: string): Promise<number> {
    const res = await this.pool.query(
      `SELECT COALESCE(SUM(cnt), 0)::int AS total FROM (
         SELECT COUNT(*)::int AS cnt
         FROM dm_conversations c
         JOIN dm_messages m ON m.conversation_id = c.id
         WHERE (c.user_a_id = $1 OR c.user_b_id = $1)
           AND m.sender_id <> $1
           AND m.deleted_at IS NULL
           AND m.created_at > (CASE WHEN c.user_a_id = $1 THEN c.user_a_last_read_at ELSE c.user_b_last_read_at END)
       ) sub`,
      [userId]
    );
    return Number(res.rows[0]?.total ?? 0);
  }

  async markDmConversationRead(conversationId: string, userId: string): Promise<string> {
    const res = await this.pool.query(
      `UPDATE dm_conversations
       SET user_a_last_read_at = CASE WHEN user_a_id = $2 THEN NOW() ELSE user_a_last_read_at END,
           user_b_last_read_at = CASE WHEN user_b_id = $2 THEN NOW() ELSE user_b_last_read_at END
       WHERE id = $1 AND (user_a_id = $2 OR user_b_id = $2)
       RETURNING CASE WHEN user_a_id = $2 THEN user_a_last_read_at ELSE user_b_last_read_at END AS read_at`,
      [conversationId, userId]
    );
    return res.rows[0]?.read_at ? new Date(String(res.rows[0].read_at)).toISOString() : new Date().toISOString();
  }

  private async hydrateDmMessages(
    rows: Array<Record<string, unknown>>,
    viewerId: string
  ): Promise<DmMessageViewRecord[]> {
    if (rows.length === 0) return [];
    const messageIds = rows.map((r) => String(r.id));
    const reactRes = await this.pool.query(
      `SELECT message_id, emoji, COUNT(*)::int AS count, BOOL_OR(user_id = $2) AS reacted_by_me
       FROM dm_message_reactions
       WHERE message_id = ANY($1::text[])
       GROUP BY message_id, emoji
       ORDER BY MIN(created_at) ASC`,
      [messageIds, viewerId]
    );
    const reactMap = new Map<string, Array<{ emoji: string; count: number; reactedByMe: boolean }>>();
    for (const rr of reactRes.rows) {
      const mid = String(rr.message_id);
      const list = reactMap.get(mid) ?? [];
      list.push({ emoji: String(rr.emoji), count: Number(rr.count), reactedByMe: Boolean(rr.reacted_by_me) });
      reactMap.set(mid, list);
    }

    return rows.map((r) => {
      const deletedAt = r.deleted_at ? new Date(String(r.deleted_at)).toISOString() : null;
      const replyId = r.reply_to_id ? String(r.reply_to_id) : null;
      const replyTo =
        replyId && r.reply_sender_name
          ? {
              id: replyId,
              senderId: String(r.reply_sender_id ?? ""),
              senderDisplayName: String(r.reply_sender_name),
              content: r.reply_deleted_at ? "Message deleted" : String(r.reply_content ?? ""),
              deleted: Boolean(r.reply_deleted_at),
            }
          : null;
      return {
        id: String(r.id),
        conversationId: String(r.conversation_id),
        senderId: String(r.sender_id),
        senderDisplayName: String(r.sender_display_name),
        senderAvatarKey: String(r.sender_avatar_key ?? "pixel-1"),
        content: deletedAt ? "" : String(r.content ?? ""),
        imageData: deletedAt ? null : (r.image_data ? String(r.image_data) : null),
        replyToId: replyId,
        replyTo,
        reactions: deletedAt ? [] : reactMap.get(String(r.id)) ?? [],
        editedAt: r.edited_at ? new Date(String(r.edited_at)).toISOString() : null,
        deletedAt,
        createdAt: new Date(String(r.created_at)).toISOString(),
      };
    });
  }

  async listDmMessages(opts: {
    conversationId: string;
    viewerId: string;
    limit?: number;
    before?: string;
  }): Promise<{ messages: DmMessageViewRecord[]; hasMore: boolean }> {
    const limit = Math.min(Math.max(opts.limit ?? 50, 1), 100);
    const params: unknown[] = [opts.conversationId, limit + 1];
    let beforeClause = "";
    if (opts.before) {
      params.push(opts.before);
      beforeClause = `AND m.created_at < $3::timestamptz`;
    }
    const res = await this.pool.query(
      `SELECT m.*,
              u.display_name AS sender_display_name, u.avatar_key AS sender_avatar_key,
              rm.sender_id AS reply_sender_id, ru.display_name AS reply_sender_name,
              rm.content AS reply_content, rm.deleted_at AS reply_deleted_at
       FROM dm_messages m
       JOIN users u ON u.id = m.sender_id
       LEFT JOIN dm_messages rm ON rm.id = m.reply_to_id
       LEFT JOIN users ru ON ru.id = rm.sender_id
       WHERE m.conversation_id = $1 ${beforeClause}
       ORDER BY m.created_at DESC
       LIMIT $2`,
      params
    );
    const hasMore = res.rows.length > limit;
    const sliced = hasMore ? res.rows.slice(0, limit) : res.rows;
    const hydrated = await this.hydrateDmMessages(sliced.reverse(), opts.viewerId);
    return { messages: hydrated, hasMore };
  }

  async getDmMessageById(messageId: string, viewerId: string): Promise<DmMessageViewRecord | null> {
    const res = await this.pool.query(
      `SELECT m.*,
              u.display_name AS sender_display_name, u.avatar_key AS sender_avatar_key,
              rm.sender_id AS reply_sender_id, ru.display_name AS reply_sender_name,
              rm.content AS reply_content, rm.deleted_at AS reply_deleted_at
       FROM dm_messages m
       JOIN users u ON u.id = m.sender_id
       LEFT JOIN dm_messages rm ON rm.id = m.reply_to_id
       LEFT JOIN users ru ON ru.id = rm.sender_id
       WHERE m.id = $1`,
      [messageId]
    );
    if (!res.rows[0]) return null;
    const hydrated = await this.hydrateDmMessages([res.rows[0]], viewerId);
    return hydrated[0] ?? null;
  }

  async createDmMessage(input: {
    conversationId: string;
    senderId: string;
    content: string;
    imageData?: string | null;
    replyToId?: string | null;
  }): Promise<DmMessageViewRecord> {
    const id = randomUUID();
    await this.pool.query(
      `INSERT INTO dm_messages (id, conversation_id, sender_id, content, image_data, reply_to_id)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [id, input.conversationId, input.senderId, input.content, input.imageData ?? null, input.replyToId ?? null]
    );
    await this.pool.query(
      `UPDATE dm_conversations
       SET last_message_at = NOW(),
           user_a_last_read_at = CASE WHEN user_a_id = $2 THEN NOW() ELSE user_a_last_read_at END,
           user_b_last_read_at = CASE WHEN user_b_id = $2 THEN NOW() ELSE user_b_last_read_at END
       WHERE id = $1`,
      [input.conversationId, input.senderId]
    );
    const created = await this.getDmMessageById(id, input.senderId);
    if (!created) throw new Error("Failed to load created DM message");
    return created;
  }

  async editDmMessage(messageId: string, senderId: string, content: string): Promise<DmMessageViewRecord | null> {
    const res = await this.pool.query(
      `UPDATE dm_messages SET content = $3, edited_at = NOW()
       WHERE id = $1 AND sender_id = $2 AND deleted_at IS NULL
       RETURNING id`,
      [messageId, senderId, content]
    );
    if (!res.rows[0]) return null;
    return this.getDmMessageById(messageId, senderId);
  }

  async deleteDmMessage(messageId: string, senderId: string): Promise<boolean> {
    const res = await this.pool.query(
      `UPDATE dm_messages SET deleted_at = NOW(), content = '', image_data = NULL
       WHERE id = $1 AND sender_id = $2 AND deleted_at IS NULL`,
      [messageId, senderId]
    );
    return (res.rowCount ?? 0) > 0;
  }

  async toggleDmMessageReaction(
    messageId: string,
    userId: string,
    emoji: string
  ): Promise<GroupMessageReactionSummary[] | null> {
    const check = await this.pool.query(
      `SELECT 1 FROM dm_messages WHERE id = $1 AND deleted_at IS NULL`,
      [messageId]
    );
    if (check.rows.length === 0) return null;
    const exists = await this.pool.query(
      `SELECT 1 FROM dm_message_reactions WHERE message_id = $1 AND user_id = $2 AND emoji = $3`,
      [messageId, userId, emoji]
    );
    if (exists.rows.length > 0) {
      await this.pool.query(
        `DELETE FROM dm_message_reactions WHERE message_id = $1 AND user_id = $2 AND emoji = $3`,
        [messageId, userId, emoji]
      );
    } else {
      await this.pool.query(
        `INSERT INTO dm_message_reactions (message_id, user_id, emoji) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
        [messageId, userId, emoji]
      );
    }
    const reactRes = await this.pool.query(
      `SELECT emoji, COUNT(*)::int AS count, BOOL_OR(user_id = $2) AS reacted_by_me
       FROM dm_message_reactions WHERE message_id = $1
       GROUP BY emoji ORDER BY MIN(created_at) ASC`,
      [messageId, userId]
    );
    return reactRes.rows.map((r) => ({
      emoji: String(r.emoji),
      count: Number(r.count),
      reactedByMe: Boolean(r.reacted_by_me),
    }));
  }

  async createDmReport(input: {
    reporterId: string;
    reportedUserId: string;
    conversationId?: string | null;
    messageId?: string | null;
    reason: string;
  }): Promise<{ id: string; createdAt: string }> {
    const id = randomUUID();
    const res = await this.pool.query(
      `INSERT INTO dm_reports (id, reporter_id, reported_user_id, conversation_id, message_id, reason)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING created_at`,
      [id, input.reporterId, input.reportedUserId, input.conversationId ?? null, input.messageId ?? null, input.reason]
    );
    return { id, createdAt: new Date(String(res.rows[0].created_at)).toISOString() };
  }

  private mapNotification(r: Record<string, unknown>): NotificationRecord {
    return {
      id: String(r.id),
      userId: String(r.user_id),
      category: String(r.category) as NotificationCategory,
      type: String(r.type),
      title: String(r.title),
      body: String(r.body ?? ""),
      link: String(r.link ?? "/"),
      actorId: r.actor_id ? String(r.actor_id) : null,
      actorDisplayName: r.actor_display_name ? String(r.actor_display_name) : null,
      actorAvatarKey: r.actor_avatar_key ? String(r.actor_avatar_key) : null,
      dedupeKey: r.dedupe_key ? String(r.dedupe_key) : null,
      isRead: Boolean(r.is_read),
      createdAt: new Date(String(r.created_at)).toISOString(),
    };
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
    const id = randomUUID();
    const res = await this.pool.query(
      `INSERT INTO notifications (
         id, user_id, category, type, title, body, link,
         actor_id, actor_display_name, actor_avatar_key, dedupe_key
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       ON CONFLICT (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL DO NOTHING
       RETURNING *`,
      [
        id,
        input.userId,
        input.category,
        input.type,
        input.title,
        input.body,
        input.link,
        input.actorId ?? null,
        input.actorDisplayName ?? null,
        input.actorAvatarKey ?? null,
        input.dedupeKey ?? null,
      ]
    );
    return res.rows[0] ? this.mapNotification(res.rows[0]) : null;
  }

  async listNotifications(opts: {
    userId: string;
    category?: NotificationCategory;
    limit?: number;
    before?: string;
  }): Promise<{ notifications: NotificationRecord[]; hasMore: boolean }> {
    const limit = Math.min(Math.max(opts.limit ?? 25, 1), 100);
    const params: unknown[] = [opts.userId];
    const where: string[] = [`user_id = $1`];
    if (opts.category) {
      params.push(opts.category);
      where.push(`category = $${params.length}`);
    }
    if (opts.before) {
      params.push(opts.before);
      where.push(`created_at < $${params.length}::timestamptz`);
    }
    params.push(limit + 1);
    const res = await this.pool.query(
      `SELECT * FROM notifications
       WHERE ${where.join(" AND ")}
       ORDER BY created_at DESC
       LIMIT $${params.length}`,
      params
    );
    const hasMore = res.rows.length > limit;
    const sliced = hasMore ? res.rows.slice(0, limit) : res.rows;
    return {
      notifications: sliced.map((r) => this.mapNotification(r)),
      hasMore,
    };
  }

  async countUnreadNotifications(userId: string): Promise<number> {
    const res = await this.pool.query(
      `SELECT COUNT(*)::int AS cnt FROM notifications WHERE user_id = $1 AND is_read = FALSE`,
      [userId]
    );
    return Number(res.rows[0]?.cnt ?? 0);
  }

  async markNotificationRead(id: string, userId: string): Promise<boolean> {
    const res = await this.pool.query(
      `UPDATE notifications SET is_read = TRUE WHERE id = $1 AND user_id = $2`,
      [id, userId]
    );
    return (res.rowCount ?? 0) > 0;
  }

  async markAllNotificationsRead(userId: string): Promise<number> {
    const res = await this.pool.query(
      `UPDATE notifications SET is_read = TRUE WHERE user_id = $1 AND is_read = FALSE`,
      [userId]
    );
    return res.rowCount ?? 0;
  }

  async deleteNotification(id: string, userId: string): Promise<boolean> {
    const res = await this.pool.query(
      `DELETE FROM notifications WHERE id = $1 AND user_id = $2`,
      [id, userId]
    );
    return (res.rowCount ?? 0) > 0;
  }

  async clearReadNotifications(userId: string): Promise<number> {
    const res = await this.pool.query(
      `DELETE FROM notifications WHERE user_id = $1 AND is_read = TRUE`,
      [userId]
    );
    return res.rowCount ?? 0;
  }

  async getNotificationPreferences(userId: string): Promise<NotificationPreferencesRecord> {
    const res = await this.pool.query(
      `INSERT INTO notification_preferences (user_id)
       VALUES ($1)
       ON CONFLICT (user_id) DO UPDATE SET user_id = notification_preferences.user_id
       RETURNING *`,
      [userId]
    );
    const r = res.rows[0];
    return {
      userId: String(r.user_id),
      directMessages: Boolean(r.direct_messages),
      friendRequests: Boolean(r.friend_requests),
      groups: Boolean(r.groups),
      servers: Boolean(r.servers),
      voiceInvites: Boolean(r.voice_invites),
      systemAnnouncements: Boolean(r.system_announcements),
      updatedAt: new Date(String(r.updated_at)).toISOString(),
    };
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
    const merged = { ...cur, ...patch };
    const res = await this.pool.query(
      `UPDATE notification_preferences
       SET direct_messages=$2, friend_requests=$3, groups=$4, servers=$5, voice_invites=$6, system_announcements=$7, updated_at=NOW()
       WHERE user_id=$1
       RETURNING *`,
      [
        userId,
        merged.directMessages,
        merged.friendRequests,
        merged.groups,
        merged.servers,
        merged.voiceInvites,
        merged.systemAnnouncements,
      ]
    );
    const r = res.rows[0];
    return {
      userId: String(r.user_id),
      directMessages: Boolean(r.direct_messages),
      friendRequests: Boolean(r.friend_requests),
      groups: Boolean(r.groups),
      servers: Boolean(r.servers),
      voiceInvites: Boolean(r.voice_invites),
      systemAnnouncements: Boolean(r.system_announcements),
      updatedAt: new Date(String(r.updated_at)).toISOString(),
    };
  }

  private buildPeriodWhere(period: LeaderboardPeriod): string {
    if (period === "daily") return `AND m.ended_at >= NOW() - INTERVAL '24 hours'`;
    if (period === "weekly") return `AND m.ended_at >= NOW() - INTERVAL '7 days'`;
    if (period === "monthly") return `AND m.ended_at >= NOW() - INTERVAL '30 days'`;
    return "";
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
    const offset = (page - 1) * limit;
    const gameFilter = opts.gameType && opts.gameType !== "all" ? opts.gameType : null;
    const periodClause = this.buildPeriodWhere(period);

    const params: unknown[] = [];
    let gameClause = "";
    if (gameFilter) {
      params.push(gameFilter);
      gameClause = `AND m.game_type = $${params.length}`;
    }

    const searchQ = opts.search?.trim().toLowerCase() ?? "";
    let searchClause = "";
    const pagedParams = [...params];
    if (searchQ) {
      pagedParams.push(`%${searchQ}%`);
      searchClause = `WHERE (LOWER(r.display_name) LIKE $${pagedParams.length} OR LOWER(r.player_id) LIKE $${pagedParams.length})`;
    }
    pagedParams.push(limit, offset);
    const limitIdx = pagedParams.length - 1;
    const offsetIdx = pagedParams.length;

    const cte = `
      WITH agg AS (
        SELECT
          u.id AS user_id,
          u.player_id,
          u.display_name,
          u.avatar_key,
          COUNT(*)::int AS games_played,
          SUM(CASE WHEN mp.result = 'win' THEN 1 ELSE 0 END)::int AS wins,
          SUM(CASE WHEN mp.result = 'loss' THEN 1 ELSE 0 END)::int AS losses,
          COALESCE(SUM(mp.score), 0)::bigint AS total_score,
          COALESCE(MAX(mp.score), 0)::int AS best_score,
          MAX(m.ended_at) AS last_played_at
        FROM match_players mp
        JOIN matches m ON m.id = mp.match_id
        JOIN users u ON u.id = mp.user_id
        WHERE mp.user_id IS NOT NULL
          AND u.is_disabled = FALSE
          ${gameClause}
          ${periodClause}
        GROUP BY u.id, u.player_id, u.display_name, u.avatar_key
      ),
      ranked AS (
        SELECT
          *,
          ROUND((wins::numeric / GREATEST(games_played, 1)) * 100)::int AS win_rate,
          ROW_NUMBER() OVER (
            ORDER BY wins DESC, (wins::float / GREATEST(games_played, 1)) DESC, total_score DESC, games_played DESC, last_played_at DESC
          )::int AS rank
        FROM agg
      )
    `;

    const listRes = await this.pool.query(
      `${cte}
       SELECT r.*, COUNT(*) OVER()::int AS total_players
       FROM ranked r
       ${searchClause}
       ORDER BY r.rank ASC
       LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
      pagedParams
    );

    const totalPlayers = listRes.rows[0]?.total_players ? Number(listRes.rows[0].total_players) : 0;
    const totalPages = Math.max(1, Math.ceil(totalPlayers / limit));
    const entries: LeaderboardEntry[] = listRes.rows.map((r) => ({
      rank: Number(r.rank),
      userId: String(r.user_id),
      playerId: String(r.player_id ?? ""),
      displayName: String(r.display_name),
      avatarKey: String(r.avatar_key),
      gamesPlayed: Number(r.games_played),
      wins: Number(r.wins),
      losses: Number(r.losses),
      winRate: Number(r.win_rate),
      totalScore: Number(r.total_score),
      bestScore: Number(r.best_score),
      lastPlayedAt: new Date(String(r.last_played_at)).toISOString(),
    }));

    const gamesRes = await this.pool.query(
      `SELECT m.game_type, COUNT(DISTINCT m.id)::int AS match_count
       FROM matches m
       JOIN match_players mp ON mp.match_id = m.id
       WHERE mp.user_id IS NOT NULL
       GROUP BY m.game_type
       ORDER BY match_count DESC`
    );
    const availableGames = gamesRes.rows.map((g) => ({
      gameType: String(g.game_type),
      matchCount: Number(g.match_count),
    }));

    let myRank: LeaderboardResult["myRank"] = null;
    if (opts.viewerUserId) {
      const myParams = [...params, opts.viewerUserId];
      const myRes = await this.pool.query(
        `${cte} SELECT * FROM ranked WHERE user_id = $${myParams.length}`,
        myParams
      );
      const distinctGamesRes = await this.pool.query(
        `SELECT COUNT(DISTINCT m.game_type)::int AS cnt
         FROM match_players mp
         JOIN matches m ON m.id = mp.match_id
         WHERE mp.user_id = $1`,
        [opts.viewerUserId]
      );
      const row = myRes.rows[0];
      let rankDelta: number | null = null;
      if (row) {
        const latestRes = await this.pool.query(
          `SELECT m.id FROM matches m
           JOIN match_players mp ON mp.match_id = m.id
           WHERE mp.user_id = $1 ${gameClause ? gameClause.replace(/\$1/g, "$2") : ""} ${periodClause}
           ORDER BY m.ended_at DESC LIMIT 1`,
          gameFilter ? [opts.viewerUserId, gameFilter] : [opts.viewerUserId]
        );
        const latestMatchId = latestRes.rows[0]?.id ? String(latestRes.rows[0].id) : null;
        if (latestMatchId) {
          const prevParams: unknown[] = [];
          let prevGameClause = "";
          if (gameFilter) {
            prevParams.push(gameFilter);
            prevGameClause = `AND m.game_type = $${prevParams.length}`;
          }
          prevParams.push(latestMatchId, opts.viewerUserId);
          const prevRes = await this.pool.query(
            `WITH agg AS (
               SELECT
                 u.id AS user_id,
                 COUNT(*)::int AS games_played,
                 SUM(CASE WHEN mp.result = 'win' THEN 1 ELSE 0 END)::int AS wins,
                 COALESCE(SUM(mp.score), 0)::bigint AS total_score,
                 MAX(m.ended_at) AS last_played_at
               FROM match_players mp
               JOIN matches m ON m.id = mp.match_id
               JOIN users u ON u.id = mp.user_id
               WHERE mp.user_id IS NOT NULL
                 AND u.is_disabled = FALSE
                 AND m.id <> $${prevParams.length - 1}
                 ${prevGameClause}
                 ${periodClause}
               GROUP BY u.id
             ),
             ranked AS (
               SELECT user_id, ROW_NUMBER() OVER (
                 ORDER BY wins DESC, (wins::float / GREATEST(games_played, 1)) DESC, total_score DESC, games_played DESC, last_played_at DESC
               )::int AS rank FROM agg
             )
             SELECT rank FROM ranked WHERE user_id = $${prevParams.length}`,
            prevParams
          );
          if (prevRes.rows[0]) {
            rankDelta = Number(prevRes.rows[0].rank) - Number(row.rank);
          }
        }
      }
      myRank = {
        rank: row ? Number(row.rank) : null,
        gamesPlayed: row ? Number(row.games_played) : 0,
        wins: row ? Number(row.wins) : 0,
        losses: row ? Number(row.losses) : 0,
        winRate: row ? Number(row.win_rate) : 0,
        totalScore: row ? Number(row.total_score) : 0,
        bestScore: row ? Number(row.best_score) : 0,
        gamesRankedIn: Number(distinctGamesRes.rows[0]?.cnt ?? 0),
        rankDelta,
      };
    }

    return { entries, totalPlayers, page, totalPages, availableGames, myRank };
  }

  async getPublicPlayerProfile(userId: string): Promise<PublicPlayerProfile | null> {
    const userRes = await this.pool.query(
      `SELECT id, player_id, display_name, avatar_key, created_at, last_seen_at
       FROM users WHERE id = $1 AND is_disabled = FALSE`,
      [userId]
    );
    const u = userRes.rows[0];
    if (!u) return null;

    const lb = await this.getLeaderboard({ gameType: "all", period: "all", page: 1, limit: 1, viewerUserId: userId });
    const my = lb.myRank;

    const gameStatsRes = await this.pool.query(
      `SELECT
         m.game_type,
         COUNT(*)::int AS games_played,
         SUM(CASE WHEN mp.result = 'win' THEN 1 ELSE 0 END)::int AS wins,
         SUM(CASE WHEN mp.result = 'loss' THEN 1 ELSE 0 END)::int AS losses,
         COALESCE(SUM(mp.score), 0)::bigint AS total_score,
         COALESCE(MAX(mp.score), 0)::int AS best_score
       FROM match_players mp
       JOIN matches m ON m.id = mp.match_id
       WHERE mp.user_id = $1
       GROUP BY m.game_type
       ORDER BY wins DESC, games_played DESC`,
      [userId]
    );

    const gameStats: PublicPlayerGameStat[] = gameStatsRes.rows.map((g) => {
      const gp = Number(g.games_played);
      const w = Number(g.wins);
      return {
        gameType: String(g.game_type),
        gamesPlayed: gp,
        wins: w,
        losses: Number(g.losses),
        winRate: Math.round((w / Math.max(1, gp)) * 100),
        totalScore: Number(g.total_score),
        bestScore: Number(g.best_score),
      };
    });

    const records = await this.listUserRecords(userId);
    const matches = await this.listMatches(userId);
    const recentMatches = matches.slice(0, 15).map((m) => {
      const self = m.players.find((p) => p.userId === userId);
      return {
        id: m.id,
        gameType: m.gameType,
        endedAt: m.endedAt,
        score: self?.score ?? 0,
        placement: self?.placement ?? 1,
        result: self?.result ?? "loss",
        playerCount: m.players.length,
      };
    });

    return {
      user: {
        id: String(u.id),
        playerId: String(u.player_id ?? ""),
        displayName: String(u.display_name),
        avatarKey: String(u.avatar_key),
        createdAt: new Date(String(u.created_at)).toISOString(),
        lastSeenAt: new Date(String(u.last_seen_at)).toISOString(),
      },
      totals: {
        gamesPlayed: my?.gamesPlayed ?? 0,
        wins: my?.wins ?? 0,
        losses: my?.losses ?? 0,
        winRate: my?.winRate ?? 0,
        totalScore: my?.totalScore ?? 0,
        globalRank: my?.rank ?? null,
      },
      gameStats,
      records,
      recentMatches,
    };
  }

  async adminDeleteMatch(matchId: string): Promise<boolean> {
    const res = await this.pool.query(`DELETE FROM matches WHERE id = $1`, [matchId]);
    return (res.rowCount ?? 0) > 0;
  }

  async adminUpdateMatchPlayer(
    matchId: string,
    playerId: string,
    patch: { score?: number; placement?: number; result?: string }
  ): Promise<boolean> {
    const sets: string[] = [];
    const params: unknown[] = [matchId, playerId];
    if (typeof patch.score === "number") {
      params.push(patch.score);
      sets.push(`score = $${params.length}`);
    }
    if (typeof patch.placement === "number") {
      params.push(patch.placement);
      sets.push(`placement = $${params.length}`);
    }
    if (patch.result) {
      params.push(patch.result);
      sets.push(`result = $${params.length}`);
    }
    if (sets.length === 0) return false;
    const res = await this.pool.query(
      `UPDATE match_players SET ${sets.join(", ")} WHERE match_id = $1 AND id = $2`,
      params
    );
    return (res.rowCount ?? 0) > 0;
  }

  async adminResetUserStats(userId: string): Promise<void> {
    await this.pool.query(`DELETE FROM match_players WHERE user_id = $1`, [userId]);
    await this.pool.query(`DELETE FROM user_records WHERE user_id = $1`, [userId]);
  }

  async adminListAllServers() {
    const res = await this.pool.query(
      `SELECT gs.id, gs.name, gs.game_id, gs.visibility, gs.owner_id,
              COALESCE(u.display_name, 'Unknown') AS owner_name,
              (SELECT COUNT(*)::int FROM game_server_members gsm WHERE gsm.server_id = gs.id) AS member_count,
              gs.max_players, gs.created_at
       FROM game_servers gs
       LEFT JOIN users u ON u.id = gs.owner_id
       ORDER BY gs.created_at DESC`
    );
    return res.rows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      gameId: String(r.game_id),
      visibility: String(r.visibility),
      ownerId: String(r.owner_id),
      ownerName: String(r.owner_name),
      memberCount: Number(r.member_count ?? 0),
      maxPlayers: Number(r.max_players ?? 12),
      createdAt: new Date(String(r.created_at)).toISOString(),
    }));
  }

  async adminListAllVoiceChannels() {
    const res = await this.pool.query(
      `SELECT id, name, visibility, owner_id, max_participants, created_at
       FROM voice_channels
       ORDER BY created_at DESC`
    );
    return res.rows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      visibility: String(r.visibility),
      creatorId: String(r.owner_id),
      maxParticipants: Number(r.max_participants ?? 12),
      createdAt: new Date(String(r.created_at)).toISOString(),
    }));
  }
}
