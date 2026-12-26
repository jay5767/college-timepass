import express, { type Request, type Response, type Router } from "express";
import { z } from "zod";
import type { AuthConfig } from "../auth/config.js";
import { requireCsrf, resolveUserFromRequest } from "../auth/routes.js";
import type { GroupRecord, IDataStore, UserRecord } from "../db/types.js";
import type { NotifyUserFn } from "../notifications/routes.js";

const createGroupSchema = z
  .object({
    name: z.string().trim().min(2, "Group name must be at least 2 characters.").max(40, "Group name max 40 characters."),
    description: z.string().trim().max(240, "Description max 240 characters.").optional().default(""),
    iconKey: z.string().trim().min(1).max(32).optional().default("shield"),
    visibility: z.enum(["public", "private"]).optional().default("public"),
  })
  .strict();

const updateGroupSchema = z
  .object({
    name: z.string().trim().min(2).max(40).optional(),
    description: z.string().trim().max(240).optional(),
    iconKey: z.string().trim().min(1).max(32).optional(),
    visibility: z.enum(["public", "private"]).optional(),
  })
  .strict();

const inviteMemberSchema = z
  .object({
    targetUserId: z.string().min(1).max(100),
  })
  .strict();

const joinGroupSchema = z
  .object({
    inviteCode: z.string().trim().max(32).optional(),
  })
  .strict();

export function createGroupsRouter(opts: {
  store: IDataStore;
  getConfig: () => AuthConfig;
  isUserOnline?: (userId: string) => boolean;
  notifyUser?: NotifyUserFn;
}): Router {
  const { store, getConfig, isUserOnline, notifyUser } = opts;
  const router = express.Router();

  const checkOnline = (userId: string, lastSeenAt: string): boolean => {
    if (isUserOnline?.(userId)) return true;
    const ts = Date.parse(lastSeenAt);
    return Number.isFinite(ts) && Date.now() - ts < 90_000;
  };

  async function requireUser(req: Request, res: Response): Promise<UserRecord | null> {
    const user = await resolveUserFromRequest(req, store, getConfig());
    if (!user) {
      res.status(401).json({ ok: false, error: "Sign in required to use Groups & Communities." });
      return null;
    }
    return user;
  }

  async function summarizeGroup(
    g: GroupRecord,
    viewerId: string,
    pendingJoinIds: Set<string>,
    pendingInviteGroupIds: Set<string>
  ) {
    const members = await store.listGroupMembers(g.id);
    const onlineCount = members.filter((m) => checkOnline(m.userId, m.lastSeenAt)).length;
    const isMember = members.some((m) => m.userId === viewerId);
    const isOwner = g.ownerId === viewerId;
    return {
      id: g.id,
      name: g.name,
      description: g.description,
      iconKey: g.iconKey,
      visibility: g.visibility,
      ownerId: g.ownerId,
      memberCount: members.length,
      onlineCount,
      isMember,
      isOwner,
      hasPendingJoinRequest: pendingJoinIds.has(g.id),
      hasPendingInvitation: pendingInviteGroupIds.has(g.id),
      inviteCode: isOwner || (isMember && g.visibility === "public") ? g.inviteCode : undefined,
      createdAt: g.createdAt,
    };
  }

  router.get("/api/groups", async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;
    await store.updateUser(user.id, { lastSeenAt: new Date().toISOString() }).catch(() => {});

    const search = typeof req.query.q === "string" ? req.query.q.trim() : "";
    const [myRaw, discoverRaw, incomingInvites, pendingJoinIds] = await Promise.all([
      store.listGroupsForUser(user.id),
      store.listDiscoverableGroups(search || undefined),
      store.listIncomingGroupInvitations(user.id),
      store.listUserPendingGroupJoinRequestIds(user.id),
    ]);

    const pendingJoinSet = new Set(pendingJoinIds);
    const pendingInviteGroupIds = new Set(incomingInvites.map((i) => i.groupId));
    const myGroupIds = new Set(myRaw.map((g) => g.id));

    const filteredMy = search
      ? myRaw.filter(
          (g) =>
            g.name.toLowerCase().includes(search.toLowerCase()) ||
            g.description.toLowerCase().includes(search.toLowerCase())
        )
      : myRaw;

    const myGroups = await Promise.all(
      filteredMy.map((g) => summarizeGroup(g, user.id, pendingJoinSet, pendingInviteGroupIds))
    );
    const discoverGroups = await Promise.all(
      discoverRaw
        .filter((g) => !myGroupIds.has(g.id))
        .map((g) => summarizeGroup(g, user.id, pendingJoinSet, pendingInviteGroupIds))
    );

    res.json({
      myGroups,
      discoverGroups,
      invitations: incomingInvites,
    });
  });

  router.post("/api/groups", requireCsrf, async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;

    const parsed = createGroupSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: parsed.error.issues[0]?.message || "Invalid group details." });
      return;
    }

    const group = await store.createGroup({
      name: parsed.data.name,
      description: parsed.data.description,
      iconKey: parsed.data.iconKey,
      visibility: parsed.data.visibility,
      ownerId: user.id,
    });

    res.status(201).json({
      ok: true,
      group: {
        ...group,
        memberCount: 1,
        onlineCount: 1,
        isMember: true,
        isOwner: true,
      },
    });
  });

  router.get("/api/groups/:id", async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;

    const group = await store.getGroupById(req.params.id);
    if (!group) {
      res.status(404).json({ ok: false, error: "Group not found." });
      return;
    }

    const inviteParam = typeof req.query.invite === "string" ? req.query.invite.trim() : "";
    const validInviteLink = Boolean(inviteParam && inviteParam === group.inviteCode);
    const members = await store.listGroupMembers(group.id);
    const isMember = members.some((m) => m.userId === user.id);
    const isOwner = group.ownerId === user.id;
    const onlineCount = members.filter((m) => checkOnline(m.userId, m.lastSeenAt)).length;
    const pendingInvite = await store.getPendingGroupInvitation(group.id, user.id);
    const pendingJoin = await store.getPendingGroupJoinRequest(group.id, user.id);

    if (group.visibility === "private" && !isMember && !validInviteLink && !pendingInvite) {
      res.json({
        limited: true,
        group: {
          id: group.id,
          name: group.name,
          description: group.description,
          iconKey: group.iconKey,
          visibility: group.visibility,
          ownerId: group.ownerId,
          memberCount: members.length,
          onlineCount,
          isMember: false,
          isOwner: false,
          hasPendingJoinRequest: Boolean(pendingJoin),
          hasPendingInvitation: false,
          validInviteLink: false,
          createdAt: group.createdAt,
        },
        members: [],
        joinRequests: [],
        pendingInvitations: [],
      });
      return;
    }

    const [joinRequests, pendingInvitations] = isOwner
      ? await Promise.all([store.listGroupJoinRequests(group.id), store.listGroupPendingInvitations(group.id)])
      : [[], []];

    res.json({
      limited: false,
      group: {
        id: group.id,
        name: group.name,
        description: group.description,
        iconKey: group.iconKey,
        visibility: group.visibility,
        ownerId: group.ownerId,
        memberCount: members.length,
        onlineCount,
        isMember,
        isOwner,
        hasPendingJoinRequest: Boolean(pendingJoin),
        hasPendingInvitation: Boolean(pendingInvite),
        pendingInvitationId: pendingInvite?.id ?? null,
        validInviteLink,
        inviteCode: isOwner || (isMember && group.visibility === "public") ? group.inviteCode : undefined,
        createdAt: group.createdAt,
      },
      members: members.map((m) => ({
        userId: m.userId,
        playerId: m.playerId,
        displayName: m.displayName,
        avatarKey: m.avatarKey,
        role: m.role,
        online: checkOnline(m.userId, m.lastSeenAt),
        joinedAt: m.joinedAt,
      })),
      joinRequests: joinRequests.map((jr) => ({
        id: jr.id,
        userId: jr.userId,
        playerId: jr.playerId,
        displayName: jr.displayName,
        avatarKey: jr.avatarKey,
        online: checkOnline(jr.userId, jr.lastSeenAt),
        createdAt: jr.createdAt,
      })),
      pendingInvitations,
    });
  });

  router.patch("/api/groups/:id", requireCsrf, async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;

    const group = await store.getGroupById(req.params.id);
    if (!group) {
      res.status(404).json({ ok: false, error: "Group not found." });
      return;
    }
    if (group.ownerId !== user.id) {
      res.status(403).json({ ok: false, error: "Only the group owner can edit group details." });
      return;
    }

    const parsed = updateGroupSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: parsed.error.issues[0]?.message || "Invalid group update." });
      return;
    }

    const updated = await store.updateGroup(group.id, parsed.data);
    res.json({ ok: true, group: updated });
  });

  router.delete("/api/groups/:id", requireCsrf, async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;

    const group = await store.getGroupById(req.params.id);
    if (!group) {
      res.status(404).json({ ok: false, error: "Group not found." });
      return;
    }
    if (group.ownerId !== user.id) {
      res.status(403).json({ ok: false, error: "Only the group owner can delete this group." });
      return;
    }

    await store.deleteGroup(group.id);
    res.json({ ok: true });
  });

  router.post("/api/groups/:id/join", requireCsrf, async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;

    const group = await store.getGroupById(req.params.id);
    if (!group) {
      res.status(404).json({ ok: false, error: "Group not found." });
      return;
    }

    const parsed = joinGroupSchema.safeParse(req.body ?? {});
    const inviteCode = parsed.success ? parsed.data.inviteCode?.trim() : undefined;
    const validLink = Boolean(inviteCode && inviteCode === group.inviteCode);

    if (await store.isGroupMember(group.id, user.id)) {
      res.status(409).json({ ok: false, error: "You are already a member of this group." });
      return;
    }

    if (group.visibility === "private" && !validLink) {
      res.status(403).json({ ok: false, error: "This group is private. Request to join or use an invite link." });
      return;
    }

    await store.addGroupMember(group.id, user.id, "member");
    res.json({ ok: true });
  });

  router.post("/api/groups/:id/request-join", requireCsrf, async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;

    const group = await store.getGroupById(req.params.id);
    if (!group) {
      res.status(404).json({ ok: false, error: "Group not found." });
      return;
    }
    if (await store.isGroupMember(group.id, user.id)) {
      res.status(409).json({ ok: false, error: "You are already a member of this group." });
      return;
    }
    if (await store.getPendingGroupJoinRequest(group.id, user.id)) {
      res.status(409).json({ ok: false, error: "Join request already pending." });
      return;
    }

    const request = await store.createGroupJoinRequest(group.id, user.id);
    res.status(201).json({ ok: true, request });
  });

  router.post("/api/groups/:id/leave", requireCsrf, async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;

    const group = await store.getGroupById(req.params.id);
    if (!group) {
      res.status(404).json({ ok: false, error: "Group not found." });
      return;
    }
    if (group.ownerId === user.id) {
      res.status(400).json({ ok: false, error: "Group owners cannot leave. Delete the group instead." });
      return;
    }
    const removed = await store.removeGroupMember(group.id, user.id);
    if (!removed) {
      res.status(404).json({ ok: false, error: "You are not a member of this group." });
      return;
    }
    res.json({ ok: true });
  });

  router.delete("/api/groups/:id/members/:targetUserId", requireCsrf, async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;

    const group = await store.getGroupById(req.params.id);
    if (!group) {
      res.status(404).json({ ok: false, error: "Group not found." });
      return;
    }
    if (group.ownerId !== user.id) {
      res.status(403).json({ ok: false, error: "Only the group owner can remove members." });
      return;
    }
    if (req.params.targetUserId === group.ownerId) {
      res.status(400).json({ ok: false, error: "Cannot remove the group owner." });
      return;
    }

    const removed = await store.removeGroupMember(group.id, req.params.targetUserId);
    if (!removed) {
      res.status(404).json({ ok: false, error: "Member not found in group." });
      return;
    }
    res.json({ ok: true });
  });

  router.post("/api/groups/:id/invite", requireCsrf, async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;

    const group = await store.getGroupById(req.params.id);
    if (!group) {
      res.status(404).json({ ok: false, error: "Group not found." });
      return;
    }

    const isOwner = group.ownerId === user.id;
    const isMember = await store.isGroupMember(group.id, user.id);
    if (!isOwner && !(isMember && group.visibility === "public")) {
      res.status(403).json({ ok: false, error: "You do not have permission to invite members to this group." });
      return;
    }

    const parsed = inviteMemberSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, error: "Target friend is required." });
      return;
    }

    const { targetUserId } = parsed.data;
    if (targetUserId === user.id) {
      res.status(400).json({ ok: false, error: "You cannot invite yourself." });
      return;
    }

    const target = await store.getUserById(targetUserId);
    if (!target || target.isDisabled) {
      res.status(404).json({ ok: false, error: "User not found." });
      return;
    }

    if (!(await store.areFriends(user.id, targetUserId))) {
      res.status(403).json({ ok: false, error: "You can only invite your RAGNAROK friends." });
      return;
    }

    if (await store.isGroupMember(group.id, targetUserId)) {
      res.status(409).json({ ok: false, error: "This friend is already a member of the group." });
      return;
    }

    if (await store.getPendingGroupInvitation(group.id, targetUserId)) {
      res.status(409).json({ ok: false, error: "An invitation is already pending for this friend." });
      return;
    }

    const invitation = await store.createGroupInvitation(group.id, user.id, targetUserId);
    void notifyUser?.({
      userId: targetUserId,
      category: "groups",
      type: "group_invite",
      title: "Group Invitation",
      body: `${user.displayName} invited you to join ${group.name}.`,
      link: "/friends?tab=groups",
      actorId: user.id,
      actorDisplayName: user.displayName,
      actorAvatarKey: user.avatarKey,
      dedupeKey: `group_inv:${invitation.id}`,
    }).catch(() => {});
    res.status(201).json({ ok: true, invitation });
  });

  router.post("/api/groups/invitations/:inviteId/accept", requireCsrf, async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;

    const existing = await store.getGroupInvitationById(req.params.inviteId);
    if (!existing) {
      res.status(404).json({ ok: false, error: "Invitation not found." });
      return;
    }
    if (existing.receiverId !== user.id) {
      res.status(403).json({ ok: false, error: "You do not have permission to accept this invitation." });
      return;
    }
    if (existing.status !== "pending") {
      res.status(409).json({ ok: false, error: "This invitation is no longer pending." });
      return;
    }

    await store.acceptGroupInvitation(existing.id, user.id);
    res.json({ ok: true, groupId: existing.groupId });
  });

  router.post("/api/groups/invitations/:inviteId/decline", requireCsrf, async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;

    const existing = await store.getGroupInvitationById(req.params.inviteId);
    if (!existing) {
      res.status(404).json({ ok: false, error: "Invitation not found." });
      return;
    }
    if (existing.receiverId !== user.id) {
      res.status(403).json({ ok: false, error: "You do not have permission to decline this invitation." });
      return;
    }
    if (existing.status !== "pending") {
      res.status(409).json({ ok: false, error: "This invitation is no longer pending." });
      return;
    }

    await store.declineGroupInvitation(existing.id, user.id);
    res.json({ ok: true });
  });

  router.post("/api/groups/:id/invitations/:inviteId/cancel", requireCsrf, async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;

    const group = await store.getGroupById(req.params.id);
    if (!group) {
      res.status(404).json({ ok: false, error: "Group not found." });
      return;
    }
    if (group.ownerId !== user.id) {
      res.status(403).json({ ok: false, error: "Only the group owner can cancel invitations." });
      return;
    }

    const ok = await store.cancelGroupInvitation(req.params.inviteId, group.id);
    if (!ok) {
      res.status(404).json({ ok: false, error: "Pending invitation not found." });
      return;
    }
    res.json({ ok: true });
  });

  router.post("/api/groups/:id/join-requests/:requestId/accept", requireCsrf, async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;

    const group = await store.getGroupById(req.params.id);
    if (!group) {
      res.status(404).json({ ok: false, error: "Group not found." });
      return;
    }
    if (group.ownerId !== user.id) {
      res.status(403).json({ ok: false, error: "Only the group owner can approve join requests." });
      return;
    }

    const ok = await store.acceptGroupJoinRequest(req.params.requestId, group.id);
    if (!ok) {
      res.status(404).json({ ok: false, error: "Pending join request not found." });
      return;
    }
    const reqRecord = await store.getGroupJoinRequestById(req.params.requestId);
    if (reqRecord) {
      void notifyUser?.({
        userId: reqRecord.userId,
        category: "groups",
        type: "group_member_joined",
        title: "Group Request Approved",
        body: `Your request to join ${group.name} was approved.`,
        link: `/groups/${encodeURIComponent(group.id)}`,
        actorId: user.id,
        actorDisplayName: user.displayName,
        actorAvatarKey: user.avatarKey,
        dedupeKey: `group_join_acc:${reqRecord.id}`,
      }).catch(() => {});
    }
    res.json({ ok: true });
  });

  router.post("/api/groups/:id/join-requests/:requestId/decline", requireCsrf, async (req, res) => {
    const user = await requireUser(req, res);
    if (!user) return;

    const group = await store.getGroupById(req.params.id);
    if (!group) {
      res.status(404).json({ ok: false, error: "Group not found." });
      return;
    }
    if (group.ownerId !== user.id) {
      res.status(403).json({ ok: false, error: "Only the group owner can decline join requests." });
      return;
    }

    const ok = await store.declineGroupJoinRequest(req.params.requestId, group.id);
    if (!ok) {
      res.status(404).json({ ok: false, error: "Pending join request not found." });
      return;
    }
    res.json({ ok: true });
  });

  return router;
}
