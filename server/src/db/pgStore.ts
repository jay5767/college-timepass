import { randomInt, randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Pool } from "pg";
import type {
  AdminAuditRecord,
  AdminDashboardStats,
  AppDownloadPlatform,
  AppDownloadRecord,
  FeedbackRecord,
  FeedbackStatus,
  FriendProfileRecord,
  FriendRequestRecord,
  FriendRequestStatus,
  FriendRequestViewRecord,
  GuestRecord,
  IDataStore,
  JoinEventRecord,
  LoginCodeRecord,
  LoginEventRecord,
  MatchRecord,
  SessionRecord,
  UserRecord,
  UserRecordStat,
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
}
