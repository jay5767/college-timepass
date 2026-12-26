export interface UserRecord {
  id: string;
  playerId: string;
  email: string | null;
  displayName: string;
  avatarKey: string;
  googleSub: string | null;
  githubId: string | null;
  isDisabled: boolean;
  createdAt: string;
  lastSeenAt: string;
}

export interface SessionRecord {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: string;
  createdAt: string;
}

export interface LoginCodeRecord {
  id: string;
  email: string;
  codeHash: string;
  expiresAt: string;
  attempts: number;
  usedAt: string | null;
}

export interface LoginEventRecord {
  id: string;
  method: "email" | "google" | "github" | "admin" | "logout";
  result: "success" | "failed" | "blocked" | "requested";
  emailHash: string;
  ipMasked: string;
  reason: string;
  createdAt: string;
}

export interface MatchPlayerRecord {
  id: string;
  matchId: string;
  userId: string | null;
  guestName: string;
  score: number;
  placement: number;
  result: string;
}

export interface MatchRecord {
  id: string;
  roomId: string | null;
  gameType: string;
  startedAt: string;
  endedAt: string;
  players: MatchPlayerRecord[];
}

export interface UserRecordStat {
  userId: string;
  gameType: string;
  recordType: string;
  value: number;
  achievedAt: string;
}

export interface JoinEventRecord {
  id: string;
  userId: string | null;
  guestName: string;
  roomCode: string;
  gameType: string;
  ipMasked: string;
  joinedAt: string;
}

export type FeedbackCategory = "Bug" | "Idea" | "Game request" | "Other";
export type FeedbackStatus = "new" | "read" | "resolved";

export interface FeedbackRecord {
  id: string;
  userId: string | null;
  displayName: string;
  category: FeedbackCategory;
  message: string;
  contactEmail: string | null;
  status: FeedbackStatus;
  createdAt: string;
  ipMasked: string;
}

export interface AdminAuditRecord {
  id: string;
  action: string;
  target: string;
  adminIpMasked: string;
  createdAt: string;
}

export interface AdminDashboardStats {
  totalUsers: number;
  newUsersToday: number;
  joins24h: number;
  feedbackWaiting: number;
  loginFailures24h: number;
  downloads24h: number;
}

export type AppDownloadPlatform = "windows" | "android" | "pwa";

export interface AppDownloadRecord {
  id: string;
  userId: string | null;
  displayName: string;
  platform: AppDownloadPlatform;
  deviceInfo: string;
  ipMasked: string;
  createdAt: string;
}

export type FriendRequestStatus = "pending" | "accepted" | "declined" | "cancelled";

export interface FriendProfileRecord {
  userId: string;
  playerId: string;
  displayName: string;
  avatarKey: string;
  lastSeenAt: string;
  friendsSince: string;
}

export interface FriendRequestRecord {
  id: string;
  senderId: string;
  receiverId: string;
  status: FriendRequestStatus;
  createdAt: string;
  updatedAt: string;
}

export interface FriendRequestViewRecord {
  id: string;
  userId: string;
  playerId: string;
  displayName: string;
  avatarKey: string;
  lastSeenAt: string;
  createdAt: string;
}

export interface GuestRecord {
  id: string;
  guestName: string;
  ipMasked: string;
  matchesPlayed: number;
  wins: number;
  losses: number;
  bestScore: number;
  lastGame: string;
  isBanned: boolean;
  banReason: string;
  firstSeenAt: string;
  lastSeenAt: string;
}

export interface IDataStore {
  init(): Promise<void>;
  pruneOldLogs(nowMs?: number): Promise<void>;

  // Rate limits
  checkAndIncrementRateLimit(key: string, limit: number, windowMs: number, nowMs?: number): Promise<{ allowed: boolean; count: number }>;

  // Users & sessions
  getUserById(id: string): Promise<UserRecord | null>;
  getUserByEmail(email: string): Promise<UserRecord | null>;
  getUserByGoogleSub(sub: string): Promise<UserRecord | null>;
  getUserByGithubId(githubId: string): Promise<UserRecord | null>;
  createUser(input: {
    email: string | null;
    displayName: string;
    avatarKey?: string;
    googleSub?: string | null;
    githubId?: string | null;
  }): Promise<UserRecord>;
  updateUser(id: string, patch: Partial<Pick<UserRecord, "email" | "displayName" | "avatarKey" | "googleSub" | "githubId" | "isDisabled" | "lastSeenAt">>): Promise<UserRecord | null>;
  deleteUserAccount(id: string): Promise<void>;

  createSession(userId: string, tokenHash: string, expiresAt: string): Promise<SessionRecord>;
  getSessionByTokenHash(tokenHash: string): Promise<SessionRecord | null>;
  deleteSessionByTokenHash(tokenHash: string): Promise<void>;
  deleteAllUserSessions(userId: string): Promise<void>;

  // Email codes
  createLoginCode(email: string, codeHash: string, expiresAt: string): Promise<LoginCodeRecord>;
  getLatestActiveLoginCode(email: string): Promise<LoginCodeRecord | null>;
  incrementLoginCodeAttempts(id: string): Promise<number>;
  markLoginCodeUsed(id: string): Promise<void>;

  // Logs & events
  recordLoginEvent(ev: Omit<LoginEventRecord, "id" | "createdAt">): Promise<LoginEventRecord>;
  listLoginEvents(filters?: { method?: string; result?: string; date?: string }): Promise<LoginEventRecord[]>;

  recordJoinEvent(ev: Omit<JoinEventRecord, "id" | "joinedAt">): Promise<JoinEventRecord>;
  listRecentJoinEvents(limit?: number): Promise<JoinEventRecord[]>;

  recordMatch(input: {
    roomId: string | null;
    gameType: string;
    startedAt: string;
    endedAt: string;
    players: Array<{ userId: string | null; guestName: string; score: number; placement: number; result: string }>;
  }): Promise<MatchRecord>;
  listMatches(userId?: string): Promise<MatchRecord[]>;
  deleteUserMatchEntry(userId: string, matchId: string): Promise<boolean>;

  upsertRecord(userId: string, gameType: string, recordType: string, value: number, mode: "max" | "min"): Promise<void>;
  listUserRecords(userId: string): Promise<UserRecordStat[]>;

  // Feedback
  createFeedback(input: Omit<FeedbackRecord, "id" | "status" | "createdAt">): Promise<FeedbackRecord>;
  listFeedback(filters?: { status?: string; category?: string }): Promise<FeedbackRecord[]>;
  getFeedbackById(id: string): Promise<FeedbackRecord | null>;
  updateFeedbackStatus(id: string, status: FeedbackStatus): Promise<FeedbackRecord | null>;
  deleteFeedback(id: string): Promise<boolean>;

  // Admin
  listUsers(search?: string): Promise<Array<UserRecord & { matchesPlayed: number }>>;
  recordAdminAudit(action: string, target: string, adminIpMasked: string): Promise<AdminAuditRecord>;
  listAdminAudit(): Promise<AdminAuditRecord[]>;
  getDashboardStats(nowMs?: number): Promise<AdminDashboardStats>;

  // App downloads
  recordAppDownload(input: Omit<AppDownloadRecord, "id" | "createdAt">): Promise<AppDownloadRecord>;
  listAppDownloads(filters?: { platform?: string }): Promise<AppDownloadRecord[]>;

  // Friends & Friend Requests
  getUserByPlayerId(playerId: string): Promise<UserRecord | null>;
  findUserByExactUsername(username: string): Promise<UserRecord | null>;
  findUsersByQuery(query: string): Promise<UserRecord[]>;
  areFriends(userA: string, userB: string): Promise<boolean>;
  listFriends(userId: string): Promise<FriendProfileRecord[]>;
  removeFriendship(userA: string, userB: string): Promise<boolean>;
  getPendingFriendRequestBetween(userA: string, userB: string): Promise<FriendRequestRecord | null>;
  createFriendRequest(senderId: string, receiverId: string): Promise<FriendRequestRecord>;
  listIncomingFriendRequests(userId: string): Promise<FriendRequestViewRecord[]>;
  listOutgoingFriendRequests(userId: string): Promise<FriendRequestViewRecord[]>;
  getFriendRequestById(id: string): Promise<FriendRequestRecord | null>;
  acceptFriendRequest(id: string, receiverId: string): Promise<boolean>;
  declineFriendRequest(id: string, receiverId: string): Promise<boolean>;
  cancelFriendRequest(id: string, senderId: string): Promise<boolean>;

  // Guests
  upsertGuestActivity(input: {
    id: string;
    guestName: string;
    ipMasked: string;
    lastGame?: string;
    matchResult?: { score: number; isWinner: boolean };
  }): Promise<GuestRecord>;
  getGuestById(id: string): Promise<GuestRecord | null>;
  isGuestBanned(id: string): Promise<boolean>;
  listGuests(search?: string): Promise<GuestRecord[]>;
  setGuestBan(id: string, isBanned: boolean, banReason?: string): Promise<GuestRecord | null>;
  deleteGuest(id: string): Promise<boolean>;
}
