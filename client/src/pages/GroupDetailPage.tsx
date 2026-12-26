import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  Check,
  Copy,
  Crown,
  Edit3,
  Globe,
  Link as LinkIcon,
  Lock,
  LogOut,
  Send,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { PixelAvatarBadge } from "../auth/PixelAvatarBadge";
import { GROUP_ICON_OPTIONS, GroupIconBadge } from "../components/GroupIconBadge";
import { GroupChatPanel } from "../components/GroupChatPanel";
import { useToast } from "../components/Toast";
import { copyToClipboard } from "../utils/clipboard";

interface GroupDetail {
  id: string;
  name: string;
  description: string;
  iconKey: string;
  visibility: "public" | "private";
  ownerId: string;
  memberCount: number;
  onlineCount: number;
  isMember: boolean;
  isOwner: boolean;
  hasPendingJoinRequest: boolean;
  hasPendingInvitation: boolean;
  pendingInvitationId?: string | null;
  validInviteLink?: boolean;
  inviteCode?: string;
  createdAt: string;
}

interface MemberItem {
  userId: string;
  playerId: string;
  displayName: string;
  avatarKey: string;
  role: "owner" | "member";
  online: boolean;
  joinedAt: string;
}

interface JoinRequestItem {
  id: string;
  userId: string;
  playerId: string;
  displayName: string;
  avatarKey: string;
  online: boolean;
  createdAt: string;
}

interface PendingInviteItem {
  id: string;
  receiverUserId: string;
  receiverPlayerId: string;
  receiverDisplayName: string;
  receiverAvatarKey: string;
  createdAt: string;
}

interface FriendOption {
  userId: string;
  playerId: string;
  displayName: string;
  avatarKey: string;
  online: boolean;
}

export function GroupDetailPage() {
  const { groupId = "" } = useParams<{ groupId: string }>();
  const [searchParams] = useSearchParams();
  const inviteParam = searchParams.get("invite") || "";

  const { user, loading: authLoading, apiFetch, openLoginModal } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [group, setGroup] = useState<GroupDetail | null>(null);
  const [limited, setLimited] = useState(false);
  const [members, setMembers] = useState<MemberItem[]>([]);
  const [joinRequests, setJoinRequests] = useState<JoinRequestItem[]>([]);
  const [pendingInvitations, setPendingInvitations] = useState<PendingInviteItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  // Invite modal
  const [inviteOpen, setInviteOpen] = useState(false);
  const [friends, setFriends] = useState<FriendOption[]>([]);
  const [invitedFriendIds, setInvitedFriendIds] = useState<Record<string, boolean>>({});

  // Edit modal
  const [editOpen, setEditOpen] = useState(false);
  const [editName, setEditName] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [editIcon, setEditIcon] = useState("shield");
  const [editVisibility, setEditVisibility] = useState<"public" | "private">("public");
  const [savingEdit, setSavingEdit] = useState(false);

  // Delete confirmation & remove member confirmation
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmRemoveUserId, setConfirmRemoveUserId] = useState<string | null>(null);
  const [membersOpen, setMembersOpen] = useState(true);

  const loadGroup = useCallback(async () => {
    if (!user || !groupId) return;
    setLoading(true);
    setError(null);
    try {
      const qs = inviteParam ? `?invite=${encodeURIComponent(inviteParam)}` : "";
      const res = await apiFetch(`/api/groups/${groupId}${qs}`);
      if (!res.ok) {
        const d = (await res.json().catch(() => ({}))) as { error?: string };
        setError(d.error || "Group not found.");
        setGroup(null);
        return;
      }
      const data = (await res.json()) as {
        limited: boolean;
        group: GroupDetail;
        members: MemberItem[];
        joinRequests: JoinRequestItem[];
        pendingInvitations: PendingInviteItem[];
      };
      setLimited(data.limited);
      setGroup(data.group);
      setMembers(data.members ?? []);
      setJoinRequests(data.joinRequests ?? []);
      setPendingInvitations(data.pendingInvitations ?? []);
      setEditName(data.group.name);
      setEditDesc(data.group.description);
      setEditIcon(data.group.iconKey);
      setEditVisibility(data.group.visibility);
    } catch {
      setError("Network error while loading group.");
    } finally {
      setLoading(false);
    }
  }, [apiFetch, groupId, inviteParam, user]);

  useEffect(() => {
    if (user) void loadGroup();
  }, [user, loadGroup]);

  const openInviteModal = async () => {
    setInviteOpen(true);
    try {
      const res = await apiFetch("/api/friends");
      if (res.ok) {
        const data = (await res.json()) as { friends?: FriendOption[] };
        setFriends(data.friends ?? []);
      }
    } catch {
      // ignore
    }
  };

  const handleJoin = async () => {
    if (!group) return;
    setBusyId("join");
    try {
      const res = await apiFetch(`/api/groups/${group.id}/join`, {
        method: "POST",
        body: JSON.stringify(inviteParam ? { inviteCode: inviteParam } : {}),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        showToast(data.error || "Could not join group.", "error");
        return;
      }
      showToast(`Joined ${group.name}!`, "success");
      await loadGroup();
    } finally {
      setBusyId(null);
    }
  };

  const handleRequestJoin = async () => {
    if (!group) return;
    setBusyId("req");
    try {
      const res = await apiFetch(`/api/groups/${group.id}/request-join`, { method: "POST" });
      if (res.ok) {
        showToast("Join request sent!", "success");
        await loadGroup();
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleAcceptOwnInvite = async () => {
    if (!group?.pendingInvitationId) return;
    setBusyId("accept-inv");
    try {
      const res = await apiFetch(`/api/groups/invitations/${group.pendingInvitationId}/accept`, {
        method: "POST",
      });
      if (res.ok) {
        showToast(`Joined ${group.name}!`, "success");
        await loadGroup();
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleLeave = async () => {
    if (!group) return;
    setBusyId("leave");
    try {
      const res = await apiFetch(`/api/groups/${group.id}/leave`, { method: "POST" });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        showToast(data.error || "Unable to leave group.", "error");
        return;
      }
      showToast("You left the group.", "info");
      navigate("/friends?tab=groups");
    } finally {
      setBusyId(null);
    }
  };

  const handleInviteFriend = async (friendId: string) => {
    if (!group) return;
    setBusyId(friendId);
    try {
      const res = await apiFetch(`/api/groups/${group.id}/invite`, {
        method: "POST",
        body: JSON.stringify({ targetUserId: friendId }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        showToast(data.error || "Could not invite friend.", "error");
        return;
      }
      setInvitedFriendIds((prev) => ({ ...prev, [friendId]: true }));
      showToast("Group invitation sent!", "success");
      await loadGroup();
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!group) return;
    setSavingEdit(true);
    try {
      const res = await apiFetch(`/api/groups/${group.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: editName.trim(),
          description: editDesc.trim(),
          iconKey: editIcon,
          visibility: editVisibility,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        showToast(data.error || "Failed to update group.", "error");
        return;
      }
      showToast("Group details updated!", "success");
      setEditOpen(false);
      await loadGroup();
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteGroup = async () => {
    if (!group) return;
    setBusyId("delete");
    try {
      const res = await apiFetch(`/api/groups/${group.id}`, { method: "DELETE" });
      if (res.ok) {
        showToast("Group deleted.", "info");
        navigate("/friends?tab=groups");
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleRemoveMember = async (targetUserId: string) => {
    if (!group) return;
    setBusyId(targetUserId);
    try {
      const res = await apiFetch(`/api/groups/${group.id}/members/${targetUserId}`, {
        method: "DELETE",
      });
      if (res.ok) {
        showToast("Member removed.", "info");
        setConfirmRemoveUserId(null);
        await loadGroup();
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleJoinReqAction = async (requestId: string, action: "accept" | "decline") => {
    if (!group) return;
    setBusyId(requestId);
    try {
      const res = await apiFetch(`/api/groups/${group.id}/join-requests/${requestId}/${action}`, {
        method: "POST",
      });
      if (res.ok) {
        showToast(action === "accept" ? "Member approved!" : "Request declined.", "info");
        await loadGroup();
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleCancelInvite = async (inviteId: string) => {
    if (!group) return;
    setBusyId(inviteId);
    try {
      const res = await apiFetch(`/api/groups/${group.id}/invitations/${inviteId}/cancel`, {
        method: "POST",
      });
      if (res.ok) {
        await loadGroup();
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleCopyGroupLink = async () => {
    if (!group) return;
    const url = group.inviteCode
      ? `${window.location.origin}/groups/${group.id}?invite=${encodeURIComponent(group.inviteCode)}`
      : `${window.location.origin}/groups/${group.id}`;
    if (await copyToClipboard(url)) {
      setCopiedLink(true);
      showToast("Group invite link copied!", "success");
      setTimeout(() => setCopiedLink(false), 1800);
    }
  };

  if (authLoading) {
    return (
      <div className="ctp-container py-12 max-w-5xl">
        <div className="rounded-3xl border border-violet-500/25 bg-[#0c0818] p-8 text-center text-sm text-violet-200/70 animate-pulse">
          Loading group...
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="ctp-container py-14 max-w-md">
        <div className="beam">
          <div className="beam-inner bg-[#0e0a1b] p-8 text-center space-y-4">
            <Users className="w-10 h-10 mx-auto text-violet-400" />
            <h1 className="text-xl font-extrabold text-white">Sign in to View Group</h1>
            <p className="text-xs sm:text-sm text-violet-200/75">
              Sign in with your RAGNAROK account to view or join this community.
            </p>
            <button type="button" onClick={openLoginModal} className="btn fx-26 !rounded-full !px-6">
              <span className="btn-label">Sign in to Continue</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="ctp-container py-12 max-w-5xl">
        <div className="rounded-3xl border border-violet-500/25 bg-[#0c0818] p-10 text-center text-sm text-violet-200/70 animate-pulse">
          Loading group details...
        </div>
      </div>
    );
  }

  if (error || !group) {
    return (
      <div className="ctp-container py-12 max-w-lg text-center space-y-4">
        <div className="rounded-3xl border border-rose-500/35 bg-[#0c0818] p-8 space-y-3">
          <h1 className="text-xl font-extrabold text-white">{error || "Group not found"}</h1>
          <Link to="/friends?tab=groups" className="btn fx-50 !rounded-full !px-5 !text-xs inline-flex">
            <span className="btn-label">Back to Groups</span>
          </Link>
        </div>
      </div>
    );
  }

  const memberIds = new Set(members.map((m) => m.userId));
  const pendingInviteReceiverIds = new Set(pendingInvitations.map((i) => i.receiverUserId));

  return (
    <div className="ctp-container py-6 sm:py-8 max-w-6xl space-y-6">
      <div className="flex items-center justify-between gap-3">
        <Link
          to="/friends?tab=groups"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-violet-300 hover:text-white transition"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Groups
        </Link>
      </div>

      {/* Group Banner */}
      <div className="relative overflow-hidden rounded-3xl border border-violet-500/35 bg-[#0c0818] p-6 sm:p-8 shadow-[0_0_40px_rgba(139,92,246,0.18)]">
        <img
          src="/friends-torii-banner.jpg"
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover object-right opacity-70"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#090612] via-[#0c081a]/90 to-[#140b28]/45"
        />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="flex items-start sm:items-center gap-4">
            <GroupIconBadge iconKey={group.iconKey} size="lg" />
            <div className="space-y-1.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full border border-violet-400/35 bg-violet-950/70 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-violet-200">
                  {group.visibility === "private" ? (
                    <>
                      <Lock className="w-3 h-3" /> Private Group
                    </>
                  ) : (
                    <>
                      <Globe className="w-3 h-3" /> Public Group
                    </>
                  )}
                </span>
                {group.isOwner && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-bold text-amber-300">
                    <Crown className="w-3 h-3" /> Owner
                  </span>
                )}
              </div>

              <h1 className="text-2xl sm:text-3xl font-extrabold text-white truncate">{group.name}</h1>
              <p className="text-xs sm:text-sm text-violet-100/75 max-w-2xl">
                {group.description || "Welcome to this RAGNAROK gaming community."}
              </p>

              <div className="flex flex-wrap items-center gap-4 pt-1 text-xs font-mono-tabular">
                <span className="text-violet-200 flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-violet-400" />
                  {group.memberCount} {group.memberCount === 1 ? "Member" : "Members"}
                </span>
                <span className="inline-flex items-center gap-1.5 text-emerald-400 font-bold">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  {group.onlineCount} Online
                </span>
              </div>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {group.isMember ? (
              <>
                {(group.isOwner || group.visibility === "public") && (
                  <button
                    type="button"
                    onClick={() => void openInviteModal()}
                    className="btn fx-26 !min-h-[40px] !rounded-full !px-4 !text-xs"
                  >
                    <span className="btn-label">
                      <UserPlus className="w-4 h-4" />
                      <span>Invite Members</span>
                    </span>
                  </button>
                )}

                {group.inviteCode && (
                  <button
                    type="button"
                    onClick={() => void handleCopyGroupLink()}
                    className="btn fx-50 !min-h-[40px] !rounded-full !px-4 !border-violet-400/50 !text-xs"
                  >
                    <span className="btn-label">
                      {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <LinkIcon className="w-3.5 h-3.5" />}
                      <span>{copiedLink ? "Link Copied" : "Invite Link"}</span>
                    </span>
                  </button>
                )}

                {group.isOwner ? (
                  <button
                    type="button"
                    onClick={() => setEditOpen(true)}
                    className="btn fx-50 !min-h-[40px] !rounded-full !px-4 !border-violet-400/40 !text-xs"
                  >
                    <span className="btn-label">
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Edit Group</span>
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busyId === "leave"}
                    onClick={() => void handleLeave()}
                    className="btn fx-50 !min-h-[40px] !rounded-full !px-4 !border-rose-500/40 !text-rose-300 !text-xs"
                  >
                    <span className="btn-label">
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Leave Group</span>
                    </span>
                  </button>
                )}
              </>
            ) : group.hasPendingInvitation ? (
              <button
                type="button"
                disabled={busyId === "accept-inv"}
                onClick={() => void handleAcceptOwnInvite()}
                className="btn fx-26 !min-h-[42px] !rounded-full !px-5 !text-xs"
              >
                <span className="btn-label">Accept Invitation</span>
              </button>
            ) : group.visibility === "public" || group.validInviteLink ? (
              <button
                type="button"
                disabled={busyId === "join"}
                onClick={() => void handleJoin()}
                className="btn fx-26 !min-h-[42px] !rounded-full !px-5 !text-xs"
              >
                <span className="btn-label">
                  {busyId === "join" ? "Joining..." : group.validInviteLink ? "Join via Invite Link" : "Join Group"}
                </span>
              </button>
            ) : group.hasPendingJoinRequest ? (
              <span className="rounded-full border border-amber-500/35 bg-amber-500/10 px-4 py-2 text-xs font-bold text-amber-300">
                Join Request Pending
              </span>
            ) : (
              <button
                type="button"
                disabled={busyId === "req"}
                onClick={() => void handleRequestJoin()}
                className="btn fx-50 !min-h-[42px] !rounded-full !px-5 !border-violet-400/50 !text-xs"
              >
                <span className="btn-label">Request to Join</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {limited ? (
        <div className="rounded-3xl border border-violet-500/25 bg-[#0e0a1b] p-8 text-center space-y-2">
          <Lock className="w-8 h-8 mx-auto text-violet-400" />
          <div className="text-base font-bold text-white">This is a Private Group</div>
          <p className="text-xs text-violet-200/70">
            Request to join or use an invite link from a group owner to see the full member list.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Real-Time Group Chat (Members Only) */}
          {group.isMember && (
            <div className={membersOpen ? "lg:col-span-8" : "lg:col-span-12"}>
              <GroupChatPanel
                groupId={group.id}
                groupName={group.name}
                groupIconKey={group.iconKey}
                memberCount={group.memberCount}
                onlineCount={group.onlineCount}
                isOwner={group.isOwner}
                membersOpen={membersOpen}
                onToggleMembers={() => setMembersOpen((v) => !v)}
              />
            </div>
          )}

          {/* Collapsible Members & Management Panel */}
          {(!group.isMember || membersOpen) && (
            <div
              className={`${
                group.isMember
                  ? "lg:col-span-4"
                  : group.isOwner
                    ? "lg:col-span-7"
                    : "lg:col-span-12"
              } space-y-5`}
            >
              <div className="rounded-3xl border border-violet-500/25 bg-[#0e0a1b]/95 p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-extrabold text-white">Members ({members.length})</h2>
                  <span className="text-xs font-mono text-emerald-400">{group.onlineCount} online</span>
                </div>

                <div className={`grid grid-cols-1 ${group.isMember ? "" : "sm:grid-cols-2"} gap-2.5`}>
                  {members.map((m) => (
                    <div
                      key={m.userId}
                      className="rounded-2xl border border-violet-500/20 bg-[#090612] p-3 flex items-center justify-between gap-2.5"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="relative shrink-0">
                          <PixelAvatarBadge avatarKey={m.avatarKey} size={38} />
                          <span
                            className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-[#090612] ${
                              m.online ? "bg-emerald-500" : "bg-slate-500"
                            }`}
                          />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="text-sm font-bold text-white truncate">{m.displayName}</span>
                            {m.role === "owner" && (
                              <Crown className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                            )}
                          </div>
                          <div className="text-[11px] font-mono text-violet-300/75">
                            ID: {m.playerId} · {m.online ? "Online" : "Offline"}
                          </div>
                        </div>
                      </div>

                      {group.isOwner && m.role !== "owner" && (
                        <div className="shrink-0">
                          {confirmRemoveUserId === m.userId ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                disabled={busyId === m.userId}
                                onClick={() => void handleRemoveMember(m.userId)}
                                className="rounded-lg bg-rose-600 px-2 py-1 text-[10px] font-bold text-white"
                              >
                                Remove
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmRemoveUserId(null)}
                                className="rounded-lg border border-violet-500/30 px-2 py-1 text-[10px] text-violet-200"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              title={`Remove ${m.displayName}`}
                              onClick={() => setConfirmRemoveUserId(m.userId)}
                              className="rounded-lg border border-violet-500/20 p-1.5 text-violet-300/70 hover:text-rose-400 hover:border-rose-500/40 transition"
                            >
                              <UserMinus className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Owner Management Column */}
          {group.isOwner && (!group.isMember || membersOpen) && (
            <div className="lg:col-span-12 grid grid-cols-1 md:grid-cols-3 gap-5">
              {/* Join Requests */}
              <div className="rounded-3xl border border-violet-500/25 bg-[#0e0a1b]/95 p-5 space-y-3">
                <h2 className="text-sm font-extrabold text-white">
                  Join Requests ({joinRequests.length})
                </h2>
                {joinRequests.length === 0 ? (
                  <p className="text-xs text-violet-200/60">No pending join requests.</p>
                ) : (
                  <div className="space-y-2">
                    {joinRequests.map((jr) => (
                      <div
                        key={jr.id}
                        className="rounded-xl border border-violet-500/20 bg-[#090612] p-3 flex items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <PixelAvatarBadge avatarKey={jr.avatarKey} size={34} />
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-white truncate">{jr.displayName}</div>
                            <div className="text-[10px] font-mono text-violet-300/70">ID: {jr.playerId}</div>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={busyId === jr.id}
                            onClick={() => void handleJoinReqAction(jr.id, "accept")}
                            className="rounded-lg bg-emerald-600 hover:bg-emerald-500 px-2.5 py-1 text-[11px] font-bold text-white"
                          >
                            Accept
                          </button>
                          <button
                            type="button"
                            disabled={busyId === jr.id}
                            onClick={() => void handleJoinReqAction(jr.id, "decline")}
                            className="rounded-lg border border-violet-500/30 px-2.5 py-1 text-[11px] text-violet-200 hover:text-rose-400"
                          >
                            Decline
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Pending Sent Invitations */}
              <div className="rounded-3xl border border-violet-500/25 bg-[#0e0a1b]/95 p-5 space-y-3">
                <h2 className="text-sm font-extrabold text-white">
                  Sent Invitations ({pendingInvitations.length})
                </h2>
                {pendingInvitations.length === 0 ? (
                  <p className="text-xs text-violet-200/60">No pending invitations.</p>
                ) : (
                  <div className="space-y-2">
                    {pendingInvitations.map((inv) => (
                      <div
                        key={inv.id}
                        className="rounded-xl border border-violet-500/20 bg-[#090612] p-3 flex items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <PixelAvatarBadge avatarKey={inv.receiverAvatarKey} size={34} />
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-white truncate">{inv.receiverDisplayName}</div>
                            <div className="text-[10px] font-mono text-amber-300">Pending</div>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={busyId === inv.id}
                          onClick={() => void handleCancelInvite(inv.id)}
                          className="rounded-lg border border-violet-500/30 px-2.5 py-1 text-[11px] text-violet-200 hover:text-rose-400"
                        >
                          Cancel
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Danger Zone: Delete Group */}
              <div className="rounded-3xl border border-rose-500/30 bg-[#130916] p-5 space-y-3">
                <h2 className="text-sm font-extrabold text-rose-300">Delete Group</h2>
                <p className="text-xs text-violet-200/70">
                  Permanently removes this group, memberships, and invitations.
                </p>
                {confirmDelete ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busyId === "delete"}
                      onClick={() => void handleDeleteGroup()}
                      className="rounded-full bg-rose-600 hover:bg-rose-500 px-4 py-1.5 text-xs font-bold text-white"
                    >
                      Confirm Delete
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="rounded-full border border-violet-500/30 px-4 py-1.5 text-xs text-violet-200"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/40 px-4 py-1.5 text-xs font-bold text-rose-300 hover:bg-rose-500/15 transition"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Delete Group
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Invite Members Modal */}
      {inviteOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setInviteOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-3xl border border-violet-500/40 bg-[#0e0a1b] p-6 shadow-[0_0_48px_rgba(139,92,246,0.28)] space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-lg font-extrabold text-white">Invite Friends to {group.name}</h2>
              <button
                type="button"
                aria-label="Close invite modal"
                onClick={() => setInviteOpen(false)}
                className="rounded-xl border border-violet-500/25 p-2 text-violet-200/75 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {group.inviteCode && (
              <div className="rounded-2xl border border-violet-400/35 bg-[#090612] p-3.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[11px] font-bold text-violet-300">Shareable Invite Link</div>
                  <div className="text-[11px] font-mono text-violet-200/70 truncate">
                    {`${window.location.origin}/groups/${group.id}?invite=${group.inviteCode}`}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopyGroupLink()}
                  className="btn fx-26 !min-h-[34px] !rounded-full !px-3.5 !text-xs shrink-0"
                >
                  <span className="btn-label">
                    {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedLink ? "Copied" : "Copy Link"}</span>
                  </span>
                </button>
              </div>
            )}

            <div className="max-h-72 overflow-y-auto space-y-2">
              {friends.length === 0 ? (
                <p className="text-xs text-violet-200/65 py-6 text-center">
                  Add friends in the Friends tab first to invite them directly.
                </p>
              ) : (
                friends.map((f) => {
                  const alreadyIn = memberIds.has(f.userId);
                  const pending = pendingInviteReceiverIds.has(f.userId) || invitedFriendIds[f.userId];
                  return (
                    <div
                      key={f.userId}
                      className="rounded-xl border border-violet-500/20 bg-[#090612] p-3 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <PixelAvatarBadge avatarKey={f.avatarKey} size={36} />
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-white truncate">{f.displayName}</div>
                          <div className="text-[10px] font-mono text-violet-300/75">
                            ID: {f.playerId} · {f.online ? "Online" : "Offline"}
                          </div>
                        </div>
                      </div>
                      {alreadyIn ? (
                        <span className="text-[11px] font-bold text-emerald-400">Member</span>
                      ) : pending ? (
                        <span className="text-[11px] font-bold text-amber-300">Invited</span>
                      ) : (
                        <button
                          type="button"
                          disabled={busyId === f.userId}
                          onClick={() => void handleInviteFriend(f.userId)}
                          className="btn fx-26 !min-h-[32px] !rounded-full !px-3 !text-xs"
                        >
                          <span className="btn-label">
                            <Send className="w-3 h-3" /> Invite
                          </span>
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Edit Group Modal */}
      {editOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setEditOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-3xl border border-violet-500/40 bg-[#0e0a1b] p-6 shadow-[0_0_48px_rgba(139,92,246,0.28)] space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-extrabold text-white">Edit Group Details</h2>
              <button
                type="button"
                aria-label="Close edit modal"
                onClick={() => setEditOpen(false)}
                className="rounded-xl border border-violet-500/25 p-2 text-violet-200/75 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveEdit} className="space-y-4">
              <div className="space-y-1">
                <label className="text-xs font-bold text-violet-200">Group Name</label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={40}
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="ctp-input w-full text-sm !bg-[#090612] !border-violet-500/30"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-bold text-violet-200">Description</label>
                <textarea
                  rows={3}
                  maxLength={240}
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                  className="ctp-input w-full text-sm !bg-[#090612] !border-violet-500/30 resize-none"
                />
              </div>
              <div className="grid grid-cols-4 gap-2">
                {GROUP_ICON_OPTIONS.map((opt) => {
                  const Icon = opt.Icon;
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => setEditIcon(opt.key)}
                      className={`flex flex-col items-center gap-1 rounded-xl border p-2 text-[11px] font-semibold ${
                        editIcon === opt.key
                          ? "border-violet-400 bg-violet-500/20 text-white"
                          : "border-violet-500/20 bg-[#090612] text-violet-200/70"
                      }`}
                    >
                      <Icon className="w-4 h-4 text-violet-300" />
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                {(["public", "private"] as const).map((vis) => (
                  <button
                    key={vis}
                    type="button"
                    onClick={() => setEditVisibility(vis)}
                    className={`rounded-xl border p-2.5 text-xs font-bold capitalize ${
                      editVisibility === vis
                        ? "border-violet-400 bg-violet-500/20 text-white"
                        : "border-violet-500/20 bg-[#090612] text-violet-200/70"
                    }`}
                  >
                    {vis}
                  </button>
                ))}
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditOpen(false)}
                  className="btn fx-50 !min-h-[38px] !rounded-full !px-4 !text-xs"
                >
                  <span className="btn-label">Cancel</span>
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="btn fx-26 !min-h-[38px] !rounded-full !px-5 !text-xs"
                >
                  <span className="btn-label">{savingEdit ? "Saving..." : "Save Changes"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
