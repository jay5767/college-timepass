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

export type GroupVisibility = "public" | "private";
export type GroupRole = "owner" | "member";
export type GroupInviteStatus = "pending" | "accepted" | "declined" | "cancelled";

export interface GroupRecord {
  id: string;
  name: string;
  description: string;
  iconKey: string;
  visibility: GroupVisibility;
  ownerId: string;
  inviteCode: string;
  createdAt: string;
  updatedAt: string;
}

export interface GroupMemberViewRecord {
  userId: string;
  playerId: string;
  displayName: string;
  avatarKey: string;
  role: GroupRole;
  lastSeenAt: string;
  joinedAt: string;
}

export interface GroupInvitationRecord {
  id: string;
  groupId: string;
  senderId: string;
  receiverId: string;
  status: GroupInviteStatus;
  createdAt: string;
  updatedAt: string;
}

export interface GroupInvitationViewRecord {
  id: string;
  groupId: string;
  groupName: string;
  groupIconKey: string;
  groupVisibility: GroupVisibility;
  senderUserId: string;
  senderDisplayName: string;
  receiverUserId: string;
  receiverPlayerId: string;
  receiverDisplayName: string;
  receiverAvatarKey: string;
  createdAt: string;
}

export interface GroupJoinRequestRecord {
  id: string;
  groupId: string;
  userId: string;
  status: GroupInviteStatus;
  createdAt: string;
  updatedAt: string;
}

export interface GroupJoinRequestViewRecord {
  id: string;
  groupId: string;
  userId: string;
  playerId: string;
  displayName: string;
  avatarKey: string;
  lastSeenAt: string;
  createdAt: string;
}

export interface GroupMessageReactionSummary {
  emoji: string;
  count: number;
  reactedByMe: boolean;
}

export interface GroupMessageReplyPreview {
  id: string;
  senderId: string;
  senderDisplayName: string;
  content: string;
  deleted: boolean;
}

export interface GroupMessageViewRecord {
  id: string;
  groupId: string;
  senderId: string;
  senderPlayerId: string;
  senderDisplayName: string;
  senderAvatarKey: string;
  senderRole: GroupRole;
  content: string;
  replyTo: GroupMessageReplyPreview | null;
  reactions: GroupMessageReactionSummary[];
  editedAt: string | null;
  deletedAt: string | null;
  createdAt: string;
}

export type ServerVisibility = "public" | "private" | "friends_only";

export interface GameServerRecord {
  id: string;
  name: string;
  description: string;
  gameId: string;
  iconKey: string;
  visibility: ServerVisibility;
  maxPlayers: number;
  region: string;
  passwordHash: string | null;
  inviteCode: string;
  activeRoomCode: string | null;
  ownerId: string;
  createdAt: string;
  updatedAt: string;
}

export interface GameServerMemberViewRecord {
  userId: string;
  playerId: string;
  displayName: string;
  avatarKey: string;
  role: GroupRole;
  lastSeenAt: string;
  joinedAt: string;
}

export interface ServerMessageViewRecord {
  id: string;
  serverId: string;
  senderId: string;
  senderDisplayName: string;
  senderAvatarKey: string;
  senderRole: GroupRole;
  content: string;
  createdAt: string;
}

export type VoiceChannelVisibility = "public" | "private";
export type ServerChannelType = "voice" | "text";

export interface ServerChannelRecord {
  id: string;
  serverId: string;
  name: string;
  description: string;
  type: ServerChannelType;
  category: string;
  position: number;
  maxParticipants: number;
  createdAt: string;
}

export interface ServerChannelMessageViewRecord {
  id: string;
  channelId: string;
  serverId: string;
  senderId: string;
  senderDisplayName: string;
  senderAvatarKey: string;
  senderRole: GroupRole;
  content: string;
  createdAt: string;
}

export interface VoiceChannelRecord {
  id: string;
  name: string;
  description: string;
  iconKey: string;
  visibility: VoiceChannelVisibility;
  maxParticipants: number;
  inviteCode: string;
  ownerId: string;
  createdAt: string;
  updatedAt: string;
}

export interface DmConversationRecord {
  id: string;
  userAId: string;
  userBId: string;
  userALastReadAt: string;
  userBLastReadAt: string;
  lastMessageAt: string;
  createdAt: string;
}

export interface DmConversationViewRecord {
  id: string;
  peerUserId: string;
  peerPlayerId: string;
  peerDisplayName: string;
  peerAvatarKey: string;
  peerLastSeenAt: string;
  lastMessagePreview: string;
  lastMessageAt: string;
  unreadCount: number;
  peerLastReadAt: string;
  blockedByMe: boolean;
  blockedMe: boolean;
}

export interface DmMessageViewRecord {
  id: string;
  conversationId: string;
  senderId: string;
  senderDisplayName: string;
  senderAvatarKey: string;
  content: string;
  imageData: string | null;
  replyToId: string | null;
  replyTo: GroupMessageReplyPreview | null;
  reactions: GroupMessageReactionSummary[];
  editedAt: string | null;
  deletedAt: string | null;
  createdAt: string;
}

export interface BlockedUserViewRecord {
  userId: string;
  playerId: string;
  displayName: string;
  avatarKey: string;
  blockedAt: string;
}

export type NotificationCategory = "friends" | "messages" | "groups" | "servers" | "voice" | "system";

export interface NotificationRecord {
  id: string;
  userId: string;
  category: NotificationCategory;
  type: string;
  title: string;
  body: string;
  link: string;
  actorId: string | null;
  actorDisplayName: string | null;
  actorAvatarKey: string | null;
  dedupeKey: string | null;
  isRead: boolean;
  createdAt: string;
}

export interface NotificationPreferencesRecord {
  userId: string;
  directMessages: boolean;
  friendRequests: boolean;
  groups: boolean;
  servers: boolean;
  voiceInvites: boolean;
  systemAnnouncements: boolean;
  updatedAt: string;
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

  // Groups & Communities
  createGroup(input: {
    name: string;
    description: string;
    iconKey: string;
    visibility: GroupVisibility;
    ownerId: string;
  }): Promise<GroupRecord>;
  getGroupById(groupId: string): Promise<GroupRecord | null>;
  getGroupByInviteCode(inviteCode: string): Promise<GroupRecord | null>;
  updateGroup(
    groupId: string,
    patch: Partial<Pick<GroupRecord, "name" | "description" | "iconKey" | "visibility">>
  ): Promise<GroupRecord | null>;
  deleteGroup(groupId: string): Promise<boolean>;
  listGroupsForUser(userId: string): Promise<GroupRecord[]>;
  listDiscoverableGroups(search?: string): Promise<GroupRecord[]>;
  listGroupMembers(groupId: string): Promise<GroupMemberViewRecord[]>;
  isGroupMember(groupId: string, userId: string): Promise<boolean>;
  addGroupMember(groupId: string, userId: string, role?: GroupRole): Promise<boolean>;
  removeGroupMember(groupId: string, userId: string): Promise<boolean>;
  getPendingGroupInvitation(groupId: string, receiverId: string): Promise<GroupInvitationRecord | null>;
  getGroupInvitationById(id: string): Promise<GroupInvitationRecord | null>;
  createGroupInvitation(groupId: string, senderId: string, receiverId: string): Promise<GroupInvitationRecord>;
  listIncomingGroupInvitations(userId: string): Promise<GroupInvitationViewRecord[]>;
  listGroupPendingInvitations(groupId: string): Promise<GroupInvitationViewRecord[]>;
  acceptGroupInvitation(id: string, receiverId: string): Promise<boolean>;
  declineGroupInvitation(id: string, receiverId: string): Promise<boolean>;
  cancelGroupInvitation(id: string, groupId: string): Promise<boolean>;
  getPendingGroupJoinRequest(groupId: string, userId: string): Promise<GroupJoinRequestRecord | null>;
  getGroupJoinRequestById(id: string): Promise<GroupJoinRequestRecord | null>;
  createGroupJoinRequest(groupId: string, userId: string): Promise<GroupJoinRequestRecord>;
  listGroupJoinRequests(groupId: string): Promise<GroupJoinRequestViewRecord[]>;
  listUserPendingGroupJoinRequestIds(userId: string): Promise<string[]>;
  acceptGroupJoinRequest(id: string, groupId: string): Promise<boolean>;
  declineGroupJoinRequest(id: string, groupId: string): Promise<boolean>;

  // Group Chat
  listGroupMessages(opts: {
    groupId: string;
    viewerId: string;
    limit?: number;
    before?: string;
  }): Promise<{ messages: GroupMessageViewRecord[]; hasMore: boolean }>;
  getGroupMessageById(messageId: string, viewerId: string): Promise<GroupMessageViewRecord | null>;
  createGroupMessage(input: {
    groupId: string;
    senderId: string;
    content: string;
    replyToId?: string | null;
  }): Promise<GroupMessageViewRecord>;
  editGroupMessage(messageId: string, senderId: string, content: string): Promise<GroupMessageViewRecord | null>;
  deleteGroupMessage(messageId: string, actorId: string, isOwner: boolean): Promise<boolean>;
  toggleGroupMessageReaction(
    messageId: string,
    userId: string,
    emoji: string
  ): Promise<GroupMessageReactionSummary[] | null>;

  // Game Servers
  createGameServer(input: {
    name: string;
    description: string;
    gameId: string;
    iconKey: string;
    visibility: ServerVisibility;
    maxPlayers: number;
    region: string;
    passwordHash: string | null;
    ownerId: string;
  }): Promise<GameServerRecord>;
  getGameServerById(serverId: string): Promise<GameServerRecord | null>;
  updateGameServer(
    serverId: string,
    patch: Partial<
      Pick<GameServerRecord, "name" | "description" | "gameId" | "iconKey" | "visibility" | "maxPlayers" | "region" | "passwordHash" | "activeRoomCode">
    >
  ): Promise<GameServerRecord | null>;
  deleteGameServer(serverId: string): Promise<boolean>;
  listAllGameServers(): Promise<GameServerRecord[]>;
  listGameServersForUser(userId: string): Promise<GameServerRecord[]>;
  listGameServerMembers(serverId: string): Promise<GameServerMemberViewRecord[]>;
  isGameServerMember(serverId: string, userId: string): Promise<boolean>;
  addGameServerMember(serverId: string, userId: string, role?: GroupRole): Promise<boolean>;
  removeGameServerMember(serverId: string, userId: string): Promise<boolean>;
  touchGameServerActivity(serverId: string): Promise<void>;
  pruneInactiveGameServers(cutoffIso: string): Promise<number>;
  listGameServerMessages(serverId: string, limit?: number): Promise<ServerMessageViewRecord[]>;
  createGameServerMessage(serverId: string, senderId: string, content: string): Promise<ServerMessageViewRecord>;

  // Voice Channels
  createVoiceChannel(input: {
    name: string;
    description: string;
    iconKey: string;
    visibility: VoiceChannelVisibility;
    maxParticipants: number;
    ownerId: string;
  }): Promise<VoiceChannelRecord>;
  getVoiceChannelById(channelId: string): Promise<VoiceChannelRecord | null>;
  getVoiceChannelByInviteCode(inviteCode: string): Promise<VoiceChannelRecord | null>;
  updateVoiceChannel(
    channelId: string,
    patch: Partial<Pick<VoiceChannelRecord, "name" | "description" | "iconKey" | "visibility" | "maxParticipants">>
  ): Promise<VoiceChannelRecord | null>;
  deleteVoiceChannel(channelId: string): Promise<boolean>;
  listAllVoiceChannels(): Promise<VoiceChannelRecord[]>;
  listVoiceChannelsForUser(userId: string): Promise<VoiceChannelRecord[]>;
  isVoiceChannelMember(channelId: string, userId: string): Promise<boolean>;
  addVoiceChannelMember(channelId: string, userId: string, role?: GroupRole): Promise<boolean>;
  removeVoiceChannelMember(channelId: string, userId: string): Promise<boolean>;
  listVoiceChannelMembers(channelId: string): Promise<GroupMemberViewRecord[]>;
  touchVoiceChannelActivity(channelId: string): Promise<void>;
  pruneInactiveVoiceChannels(cutoffIso: string, activeChannelIds: string[]): Promise<number>;

  // Server Channels (Discord-style Voice & Text channels per server)
  listServerChannels(serverId: string): Promise<ServerChannelRecord[]>;
  getServerChannelById(channelId: string): Promise<ServerChannelRecord | null>;
  createServerChannel(input: {
    serverId: string;
    name: string;
    description: string;
    type: ServerChannelType;
    category: string;
    position: number;
    maxParticipants?: number;
  }): Promise<ServerChannelRecord>;
  updateServerChannel(
    channelId: string,
    patch: Partial<Pick<ServerChannelRecord, "name" | "description" | "maxParticipants">>
  ): Promise<ServerChannelRecord | null>;
  deleteServerChannel(channelId: string): Promise<boolean>;
  listServerChannelMessages(channelId: string, limit?: number): Promise<ServerChannelMessageViewRecord[]>;
  createServerChannelMessage(
    channelId: string,
    serverId: string,
    senderId: string,
    content: string
  ): Promise<ServerChannelMessageViewRecord>;

  // Direct Messages, Blocks & Reports
  blockUser(blockerId: string, blockedId: string): Promise<void>;
  unblockUser(blockerId: string, blockedId: string): Promise<boolean>;
  isBlockedEitherWay(userA: string, userB: string): Promise<boolean>;
  getBlockStatus(viewerId: string, peerId: string): Promise<{ blockedByMe: boolean; blockedMe: boolean }>;
  listBlockedUsers(blockerId: string): Promise<BlockedUserViewRecord[]>;
  getOrCreateDmConversation(userA: string, userB: string): Promise<DmConversationRecord>;
  getDmConversationById(conversationId: string): Promise<DmConversationRecord | null>;
  listDmConversationsForUser(userId: string): Promise<DmConversationViewRecord[]>;
  countTotalDmUnread(userId: string): Promise<number>;
  markDmConversationRead(conversationId: string, userId: string): Promise<string>;
  listDmMessages(opts: {
    conversationId: string;
    viewerId: string;
    limit?: number;
    before?: string;
  }): Promise<{ messages: DmMessageViewRecord[]; hasMore: boolean }>;
  getDmMessageById(messageId: string, viewerId: string): Promise<DmMessageViewRecord | null>;
  createDmMessage(input: {
    conversationId: string;
    senderId: string;
    content: string;
    imageData?: string | null;
    replyToId?: string | null;
  }): Promise<DmMessageViewRecord>;
  editDmMessage(messageId: string, senderId: string, content: string): Promise<DmMessageViewRecord | null>;
  deleteDmMessage(messageId: string, senderId: string): Promise<boolean>;
  toggleDmMessageReaction(
    messageId: string,
    userId: string,
    emoji: string
  ): Promise<GroupMessageReactionSummary[] | null>;
  createDmReport(input: {
    reporterId: string;
    reportedUserId: string;
    conversationId?: string | null;
    messageId?: string | null;
    reason: string;
  }): Promise<{ id: string; createdAt: string }>;

  // Notifications & Preferences
  createNotification(input: {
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
  }): Promise<NotificationRecord | null>;
  listNotifications(opts: {
    userId: string;
    category?: NotificationCategory;
    limit?: number;
    before?: string;
  }): Promise<{ notifications: NotificationRecord[]; hasMore: boolean }>;
  countUnreadNotifications(userId: string): Promise<number>;
  markNotificationRead(id: string, userId: string): Promise<boolean>;
  markAllNotificationsRead(userId: string): Promise<number>;
  deleteNotification(id: string, userId: string): Promise<boolean>;
  clearReadNotifications(userId: string): Promise<number>;
  getNotificationPreferences(userId: string): Promise<NotificationPreferencesRecord>;
  updateNotificationPreferences(
    userId: string,
    patch: Partial<
      Pick<
        NotificationPreferencesRecord,
        "directMessages" | "friendRequests" | "groups" | "servers" | "voiceInvites" | "systemAnnouncements"
      >
    >
  ): Promise<NotificationPreferencesRecord>;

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

  // Leaderboard & Public Profiles
  getLeaderboard(opts: {
    gameType?: string;
    period?: LeaderboardPeriod;
    page?: number;
    limit?: number;
    search?: string;
    viewerUserId?: string | null;
  }): Promise<LeaderboardResult>;
  getPublicPlayerProfile(userId: string): Promise<PublicPlayerProfile | null>;

  // Admin full management
  adminDeleteMatch(matchId: string): Promise<boolean>;
  adminUpdateMatchPlayer(
    matchId: string,
    playerId: string,
    patch: { score?: number; placement?: number; result?: string }
  ): Promise<boolean>;
  adminResetUserStats(userId: string): Promise<void>;
  adminListAllServers(): Promise<
    Array<{
      id: string;
      name: string;
      gameId: string;
      visibility: string;
      ownerId: string;
      ownerName: string;
      memberCount: number;
      maxPlayers: number;
      createdAt: string;
    }>
  >;
  adminListAllVoiceChannels(): Promise<
    Array<{
      id: string;
      name: string;
      visibility: string;
      creatorId: string;
      maxParticipants: number;
      createdAt: string;
    }>
  >;
}

export type LeaderboardPeriod = "daily" | "weekly" | "monthly" | "all";

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  playerId: string;
  displayName: string;
  avatarKey: string;
  gamesPlayed: number;
  wins: number;
  losses: number;
  winRate: number;
  totalScore: number;
  bestScore: number;
  lastPlayedAt: string;
}

export interface MyLeaderboardSummary {
  rank: number | null;
  gamesPlayed: number;
  wins: number;
  losses: number;
  winRate: number;
  totalScore: number;
  bestScore: number;
  gamesRankedIn: number;
  rankDelta: number | null;
}

export interface LeaderboardResult {
  entries: LeaderboardEntry[];
  totalPlayers: number;
  page: number;
  totalPages: number;
  availableGames: Array<{ gameType: string; matchCount: number }>;
  myRank: MyLeaderboardSummary | null;
}

export interface PublicPlayerGameStat {
  gameType: string;
  gamesPlayed: number;
  wins: number;
  losses: number;
  winRate: number;
  totalScore: number;
  bestScore: number;
}

export interface PublicPlayerProfile {
  user: {
    id: string;
    playerId: string;
    displayName: string;
    avatarKey: string;
    createdAt: string;
    lastSeenAt: string;
  };
  totals: {
    gamesPlayed: number;
    wins: number;
    losses: number;
    winRate: number;
    totalScore: number;
    globalRank: number | null;
  };
  gameStats: PublicPlayerGameStat[];
  records: UserRecordStat[];
  recentMatches: Array<{
    id: string;
    gameType: string;
    endedAt: string;
    score: number;
    placement: number;
    result: string;
    playerCount: number;
  }>;
}
