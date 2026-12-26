import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import {
  Check,
  Clock,
  Globe,
  Link as LinkIcon,
  Lock,
  Plus,
  Search,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "../auth/AuthContext";
import { copyToClipboard } from "../utils/clipboard";
import { GROUP_ICON_OPTIONS, GroupIconBadge } from "./GroupIconBadge";
import { useToast } from "./Toast";

export interface GroupSummaryItem {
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
  inviteCode?: string;
}

export interface IncomingGroupInvitationItem {
  id: string;
  groupId: string;
  groupName: string;
  groupIconKey: string;
  groupVisibility: "public" | "private";
  senderDisplayName: string;
  createdAt: string;
}

export function GroupsSection() {
  const { apiFetch } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [myGroups, setMyGroups] = useState<GroupSummaryItem[]>([]);
  const [discoverGroups, setDiscoverGroups] = useState<GroupSummaryItem[]>([]);
  const [invitations, setInvitations] = useState<IncomingGroupInvitationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedGroupId, setCopiedGroupId] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [iconKey, setIconKey] = useState<string>("shield");
  const [visibility, setVisibility] = useState<"public" | "private">("public");
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const loadGroups = useCallback(
    async (query = search) => {
      setLoading(true);
      try {
        const qs = query.trim() ? `?q=${encodeURIComponent(query.trim())}` : "";
        const res = await apiFetch(`/api/groups${qs}`);
        if (res.ok) {
          const data = (await res.json()) as {
            myGroups?: GroupSummaryItem[];
            discoverGroups?: GroupSummaryItem[];
            invitations?: IncomingGroupInvitationItem[];
          };
          setMyGroups(data.myGroups ?? []);
          setDiscoverGroups(data.discoverGroups ?? []);
          setInvitations(data.invitations ?? []);
        }
      } catch {
        showToast("Network error while loading groups.", "error");
      } finally {
        setLoading(false);
      }
    },
    [apiFetch, search, showToast]
  );

  useEffect(() => {
    void loadGroups(search);
  }, [loadGroups, search]);

  const handleCreateGroup = async (e: FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    const trimmed = name.trim();
    if (trimmed.length < 2) {
      setCreateError("Group name must be at least 2 characters.");
      return;
    }
    setCreating(true);
    try {
      const res = await apiFetch("/api/groups", {
        method: "POST",
        body: JSON.stringify({
          name: trimmed,
          description: description.trim(),
          iconKey,
          visibility,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        group?: { id: string };
        error?: string;
      };
      if (!res.ok || !data.group) {
        setCreateError(data.error || "Could not create group.");
        return;
      }
      showToast("Group created!", "success");
      setCreateOpen(false);
      setName("");
      setDescription("");
      setIconKey("shield");
      setVisibility("public");
      navigate(`/groups/${data.group.id}`);
    } catch {
      setCreateError("Network error while creating group.");
    } finally {
      setCreating(false);
    }
  };

  const handleJoinPublic = async (groupId: string) => {
    setBusyId(groupId);
    try {
      const res = await apiFetch(`/api/groups/${groupId}/join`, { method: "POST", body: "{}" });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        showToast(data.error || "Could not join group.", "error");
        return;
      }
      showToast("Joined group!", "success");
      await loadGroups();
    } finally {
      setBusyId(null);
    }
  };

  const handleRequestJoin = async (groupId: string) => {
    setBusyId(groupId);
    try {
      const res = await apiFetch(`/api/groups/${groupId}/request-join`, { method: "POST" });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        showToast(data.error || "Could not send join request.", "error");
        return;
      }
      showToast("Join request sent!", "success");
      await loadGroups();
    } finally {
      setBusyId(null);
    }
  };

  const handleAcceptInvite = async (inv: IncomingGroupInvitationItem) => {
    setBusyId(inv.id);
    try {
      const res = await apiFetch(`/api/groups/invitations/${inv.id}/accept`, { method: "POST" });
      if (res.ok) {
        showToast(`Joined ${inv.groupName}!`, "success");
        await loadGroups();
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleDeclineInvite = async (invId: string) => {
    setBusyId(invId);
    try {
      const res = await apiFetch(`/api/groups/invitations/${invId}/decline`, { method: "POST" });
      if (res.ok) {
        await loadGroups();
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleCopyGroupLink = async (g: GroupSummaryItem) => {
    const url = g.inviteCode
      ? `${window.location.origin}/groups/${g.id}?invite=${encodeURIComponent(g.inviteCode)}`
      : `${window.location.origin}/groups/${g.id}`;
    if (await copyToClipboard(url)) {
      setCopiedGroupId(g.id);
      showToast("Group invite link copied!", "success");
      setTimeout(() => setCopiedGroupId(null), 1800);
    }
  };

  const renderGroupCard = (g: GroupSummaryItem) => (
    <div key={g.id} className="beam">
      <div className="beam-inner bg-[#0f0b1d] p-5 flex flex-col justify-between gap-4 h-full">
        <div className="space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <GroupIconBadge iconKey={g.iconKey} size="md" />
              <div className="min-w-0">
                <h3 className="font-extrabold text-base text-white truncate">{g.name}</h3>
                <div className="flex items-center gap-2 mt-0.5">
                  <span className="inline-flex items-center gap-1 rounded-full border border-violet-400/30 bg-violet-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-violet-200">
                    {g.visibility === "private" ? (
                      <>
                        <Lock className="w-2.5 h-2.5" /> Private
                      </>
                    ) : (
                      <>
                        <Globe className="w-2.5 h-2.5" /> Public
                      </>
                    )}
                  </span>
                  {g.isOwner && (
                    <span className="rounded-full border border-amber-400/35 bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                      Owner
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>

          <p className="text-xs text-violet-200/75 line-clamp-2 min-h-[2rem]">
            {g.description || "No description provided."}
          </p>
        </div>

        <div className="space-y-3 pt-2 border-t border-violet-500/15">
          <div className="flex items-center justify-between text-[11px] font-mono-tabular">
            <span className="text-violet-200/80 flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-violet-400" />
              {g.memberCount} {g.memberCount === 1 ? "member" : "members"}
            </span>
            <span className="inline-flex items-center gap-1.5 text-emerald-400 font-semibold">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              {g.onlineCount} online
            </span>
          </div>

          <div className="flex items-center gap-2">
            {g.isMember ? (
              <>
                <button
                  type="button"
                  onClick={() => navigate(`/groups/${g.id}`)}
                  className="btn fx-26 flex-1 !min-h-[38px] !rounded-full !text-xs"
                >
                  <span className="btn-label">View Group</span>
                </button>
                {g.inviteCode && (
                  <button
                    type="button"
                    title="Copy group invite link"
                    onClick={() => void handleCopyGroupLink(g)}
                    className="btn fx-50 !min-h-[38px] !px-3 !rounded-full !border-violet-400/35 !text-xs"
                  >
                    <span className="btn-label">
                      {copiedGroupId === g.id ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <LinkIcon className="w-3.5 h-3.5 text-violet-300" />
                      )}
                    </span>
                  </button>
                )}
              </>
            ) : g.hasPendingJoinRequest ? (
              <span className="inline-flex flex-1 justify-center items-center gap-1.5 rounded-full border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs font-bold text-amber-300">
                <Clock className="w-3.5 h-3.5" /> Request Pending
              </span>
            ) : g.visibility === "public" ? (
              <>
                <button
                  type="button"
                  disabled={busyId === g.id}
                  onClick={() => void handleJoinPublic(g.id)}
                  className="btn fx-26 flex-1 !min-h-[38px] !rounded-full !text-xs"
                >
                  <span className="btn-label">
                    {busyId === g.id ? "Joining..." : "Join Group"}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => navigate(`/groups/${g.id}`)}
                  className="btn fx-50 !min-h-[38px] !px-3.5 !rounded-full !border-violet-400/35 !text-xs !normal-case !tracking-normal"
                >
                  <span className="btn-label">View</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={busyId === g.id}
                onClick={() => void handleRequestJoin(g.id)}
                className="btn fx-50 flex-1 !min-h-[38px] !rounded-full !border-violet-400/45 !text-xs"
              >
                <span className="btn-label">
                  {busyId === g.id ? "Sending..." : "Request to Join"}
                </span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      {/* Top Toolbar: Search + Create Group */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <label className="relative flex items-center w-full sm:w-80">
          <Search className="w-4 h-4 text-violet-300/70 absolute left-3.5 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search groups..."
            aria-label="Search groups"
            className="w-full rounded-full border border-violet-500/25 bg-[#0e0a1a]/90 pl-10 pr-4 py-2 text-sm text-white placeholder:text-violet-300/50 focus:outline-none focus:border-violet-400/70 focus:shadow-[0_0_16px_rgba(139,92,246,0.28)] transition"
          />
        </label>

        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="btn fx-50 !min-h-[42px] !rounded-full !px-5 !border-violet-400/65 bg-[#150d2a]/90 !text-white shadow-[0_0_22px_rgba(139,92,246,0.35)] hover:!border-violet-300 self-start sm:self-auto"
        >
          <span className="btn-label">
            <Plus className="w-4 h-4 text-violet-300" />
            <span>Create Group</span>
          </span>
        </button>
      </div>

      {/* Incoming Group Invitations */}
      {invitations.length > 0 && (
        <div className="rounded-3xl border border-violet-400/40 bg-[#120c24]/90 p-5 space-y-3 shadow-[0_0_28px_rgba(139,92,246,0.18)]">
          <div className="text-xs font-mono uppercase tracking-wider font-bold text-violet-300">
            Group Invitations ({invitations.length})
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {invitations.map((inv) => (
              <div
                key={inv.id}
                className="rounded-2xl border border-violet-500/25 bg-[#0b0716] p-3.5 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <GroupIconBadge iconKey={inv.groupIconKey} size="sm" />
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-white truncate">{inv.groupName}</div>
                    <div className="text-[11px] text-violet-200/70 truncate">
                      Invited by {inv.senderDisplayName}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={busyId === inv.id}
                    onClick={() => void handleAcceptInvite(inv)}
                    className="rounded-full bg-emerald-600 hover:bg-emerald-500 text-white px-3 py-1.5 text-xs font-bold transition"
                  >
                    Accept
                  </button>
                  <button
                    type="button"
                    disabled={busyId === inv.id}
                    onClick={() => void handleDeclineInvite(inv.id)}
                    className="rounded-full border border-violet-500/30 px-3 py-1.5 text-xs font-semibold text-violet-200/80 hover:text-rose-400 transition"
                  >
                    Decline
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* My Groups */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base sm:text-lg font-extrabold text-white">
            My Groups ({myGroups.length})
          </h2>
        </div>

        {loading ? (
          <div className="rounded-3xl border border-violet-500/25 bg-[#0c0818] p-8 text-center text-sm text-violet-200/70 animate-pulse">
            Loading groups...
          </div>
        ) : myGroups.length === 0 ? (
          <div className="rounded-3xl border border-violet-500/25 bg-gradient-to-b from-[#0d091a] to-[#130c28] p-8 text-center space-y-3">
            <Users className="w-8 h-8 mx-auto text-violet-400 opacity-85" />
            <div className="text-base font-bold text-white">You haven&apos;t joined any groups yet</div>
            <p className="text-xs text-violet-200/70 max-w-md mx-auto">
              Create your own squad or join a public community below to team up with friends.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {myGroups.map(renderGroupCard)}
          </div>
        )}
      </div>

      {/* Discover Groups */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base sm:text-lg font-extrabold text-white">
            Discover Groups ({discoverGroups.length})
          </h2>
        </div>

        {!loading && discoverGroups.length === 0 ? (
          <div className="rounded-3xl border border-violet-500/20 bg-[#0c0818]/90 p-8 text-center text-xs text-violet-200/65">
            {search.trim()
              ? `No groups matching "${search.trim()}".`
              : "No other public groups available right now — create the first one!"}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {discoverGroups.map(renderGroupCard)}
          </div>
        )}
      </div>

      {/* Create Group Modal */}
      {createOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setCreateOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-3xl border border-violet-500/40 bg-[#0e0a1b] p-6 shadow-[0_0_48px_rgba(139,92,246,0.28)] space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-[10px] font-mono uppercase tracking-[0.22em] text-violet-400 font-bold">
                  NEW COMMUNITY
                </div>
                <h2 className="text-xl font-extrabold text-white">Create Group</h2>
              </div>
              <button
                type="button"
                aria-label="Close create group modal"
                onClick={() => setCreateOpen(false)}
                className="rounded-xl border border-violet-500/25 p-2 text-violet-200/75 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateGroup} className="space-y-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-violet-200">
                  Group Name <span className="text-rose-400">*</span>
                </label>
                <input
                  type="text"
                  required
                  maxLength={40}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Valhalla Legends"
                  className="ctp-input w-full text-sm !bg-[#090612] !border-violet-500/30"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-violet-200">
                  Description <span className="text-violet-300/60 font-normal">(optional)</span>
                </label>
                <textarea
                  rows={3}
                  maxLength={240}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="What is your group about?"
                  className="ctp-input w-full text-sm !bg-[#090612] !border-violet-500/30 resize-none"
                />
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-bold text-violet-200">Group Icon</label>
                <div className="grid grid-cols-4 gap-2">
                  {GROUP_ICON_OPTIONS.map((opt) => {
                    const selected = iconKey === opt.key;
                    const Icon = opt.Icon;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => setIconKey(opt.key)}
                        className={`flex flex-col items-center gap-1 rounded-xl border p-2.5 text-[11px] font-semibold transition ${
                          selected
                            ? "border-violet-400 bg-violet-500/20 text-white shadow-[0_0_16px_rgba(139,92,246,0.35)]"
                            : "border-violet-500/20 bg-[#090612] text-violet-200/70 hover:border-violet-400/50"
                        }`}
                      >
                        <Icon className="w-4 h-4 text-violet-300" />
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-bold text-violet-200">Visibility</label>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setVisibility("public")}
                    className={`rounded-xl border p-3 text-left transition ${
                      visibility === "public"
                        ? "border-violet-400 bg-violet-500/20 text-white"
                        : "border-violet-500/20 bg-[#090612] text-violet-200/75"
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-bold">
                      <Globe className="w-3.5 h-3.5 text-violet-300" /> Public
                    </div>
                    <p className="text-[11px] text-violet-200/65 mt-0.5">
                      Anyone can discover &amp; join.
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setVisibility("private")}
                    className={`rounded-xl border p-3 text-left transition ${
                      visibility === "private"
                        ? "border-violet-400 bg-violet-500/20 text-white"
                        : "border-violet-500/20 bg-[#090612] text-violet-200/75"
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-xs font-bold">
                      <Lock className="w-3.5 h-3.5 text-violet-300" /> Private
                    </div>
                    <p className="text-[11px] text-violet-200/65 mt-0.5">
                      Invite, link, or approval required.
                    </p>
                  </button>
                </div>
              </div>

              {createError && (
                <p className="text-xs font-semibold text-rose-400" role="alert">
                  {createError}
                </p>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-violet-500/20">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="btn fx-50 !min-h-[40px] !rounded-full !px-5 !border-violet-500/30 !text-xs"
                >
                  <span className="btn-label">Cancel</span>
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="btn fx-26 !min-h-[40px] !rounded-full !px-6 !text-xs"
                >
                  <span className="btn-label">{creating ? "Creating..." : "Create Group"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
