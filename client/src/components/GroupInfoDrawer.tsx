import React, { useState, useEffect } from "react";
import {
  X,
  ArrowLeft,
  Folder,
  Users,
  Link2,
  Copy,
  Check,
  Share2,
  Layers,
  Activity,
  Settings,
  ChevronRight,
  Trash2,
} from "lucide-react";
import { Avatar } from "./Icons";
import { Group, FileItem, GroupMemberItem, ActivityItem, User, api } from "../services/api";
import { getFileCategoryInfo, formatCardTime } from "./GroupWorkspace";
import { useToast } from "./Toast/ToastContext";

interface GroupInfoDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  group: Group | null;
  files: FileItem[];
  currentUser: User | null;
  onSelectMemberFilter?: (member: { id: string; name: string; avatar?: string }) => void;
  onDeleteGroupClick: () => void;
  onGroupUpdated: () => void;
  onPreviewFile: (file: FileItem) => void;
}

export function GroupInfoDrawer({
  isOpen,
  onClose,
  group,
  files,
  currentUser,
  onSelectMemberFilter,
  onDeleteGroupClick,
  onGroupUpdated,
  onPreviewFile,
}: GroupInfoDrawerProps) {
  const { showToast } = useToast();
  const [activeSubView, setActiveSubView] = useState<
    "overview" | "media" | "members" | "activity" | "settings"
  >("overview");
  const [members, setMembers] = useState<GroupMemberItem[]>([]);
  const [activities, setActivities] = useState<ActivityItem[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(false);
  const [loadingActivity, setLoadingActivity] = useState(false);
  const [activityError, setActivityError] = useState("");
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  // Group Settings state
  const [editName, setEditName] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const [settingsMessage, setSettingsMessage] = useState("");

  const groupId = group?.id || group?._id;
  const isAdmin = group?.role === "admin";

  // Reset to overview when group changes or drawer opens
  useEffect(() => {
    if (group) {
      setEditName(group.name || "");
      setEditDesc(group.description || "");
    }
    setActiveSubView("overview");
    setActivityError("");
  }, [groupId, isOpen]);

  // Guard against non-admins staying on activity view if role changes
  useEffect(() => {
    if (!isAdmin && activeSubView === "activity") {
      setActiveSubView("overview");
    }
  }, [isAdmin, activeSubView]);

  // Fetch members when group or drawer opens
  useEffect(() => {
    if (!groupId || !isOpen) return;

    let isMounted = true;
    setLoadingMembers(true);
    api
      .getGroupMembers(groupId)
      .then((data) => {
        if (isMounted) setMembers(data);
      })
      .catch((err) => {
        console.error("Failed to load group members:", err);
      })
      .finally(() => {
        if (isMounted) setLoadingMembers(false);
      });

    return () => {
      isMounted = false;
    };
  }, [groupId, isOpen]);

  // Fetch activities when admin opens activity view
  useEffect(() => {
    if (!groupId || !isOpen || activeSubView !== "activity" || !isAdmin) return;

    let isMounted = true;
    setLoadingActivity(true);
    setActivityError("");
    api
      .getGroupActivity(groupId)
      .then((data) => {
        if (isMounted) setActivities(data);
      })
      .catch((err: any) => {
        if (isMounted) {
          setActivityError(err?.message || "Failed to load group activity.");
        }
      })
      .finally(() => {
        if (isMounted) setLoadingActivity(false);
      });

    return () => {
      isMounted = false;
    };
  }, [groupId, isOpen, activeSubView, isAdmin]);

  if (!group || !isOpen) return null;

  const memberCount = members.length || group.memberCount || 1;
  const spacedInviteCode = group.inviteCode.split("").join(" ");

  // Copy code handler
  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(group.inviteCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      showToast({
        type: "error",
        title: "Copy failed",
        message: "Unable to copy invitation code to clipboard.",
      });
    }
  };

  // Share link handler
  const handleShareLink = async () => {
    const inviteLink = `${window.location.origin}?invite=${group.inviteCode}`;
    try {
      if (navigator.share) {
        await navigator.share({
          title: `Join ${group.name} on FileShare`,
          text: `Join our group "${group.name}" using permanent code ${group.inviteCode}`,
          url: inviteLink,
        });
      } else {
        await navigator.clipboard.writeText(inviteLink);
        setCopiedLink(true);
        setTimeout(() => setCopiedLink(false), 2000);
      }
    } catch {
      try {
        await navigator.clipboard.writeText(inviteLink);
        setCopiedLink(true);
        setTimeout(() => setCopiedLink(false), 2000);
      } catch {
        // user cancelled share sheet cleanly
      }
    }
  };

  // Save Settings handler
  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editName.trim() || !groupId) return;
    setIsSavingSettings(true);
    setSettingsMessage("");
    try {
      await api.updateGroup(groupId, {
        name: editName.trim(),
        description: editDesc.trim(),
      });
      setSettingsMessage("Group details updated successfully!");
      onGroupUpdated();
      setTimeout(() => setSettingsMessage(""), 3000);
    } catch (err: any) {
      setSettingsMessage(err.message || "Failed to update group");
    } finally {
      setIsSavingSettings(false);
    }
  };

  // Remove member handler
  const handleRemoveMember = async (userId: string, memberName: string) => {
    if (!groupId) return;
    if (!window.confirm(`Are you sure you want to remove ${memberName} from this group?`)) return;
    try {
      await api.removeGroupMember(groupId, userId);
      setMembers((prev) => prev.filter((m) => m.userId !== userId && m._id !== userId));
      onGroupUpdated();
      showToast({
        type: "success",
        title: "Member removed",
        message: `${memberName} has been removed from the group.`,
      });
    } catch (err: any) {
      showToast({
        type: "error",
        title: "Failed to remove member",
        message: err.message || "Please try again.",
      });
    }
  };

  // Count files per member in this group
  const memberFileCounts = files.reduce((acc, f) => {
    const uploaderId = f.uploadedBy?._id;
    if (uploaderId) {
      acc[uploaderId] = (acc[uploaderId] || 0) + 1;
    }
    return acc;
  }, {} as Record<string, number>);

  return (
    <aside className="fileshare-group-info-drawer" aria-label="Group Information">
      {/* Drawer Top Bar */}
      <div className="drawer-top-header">
        <div className="drawer-top-left">
          {activeSubView !== "overview" && (
            <button
              type="button"
              className="drawer-back-btn"
              onClick={() => setActiveSubView("overview")}
              aria-label="Back to overview"
            >
              <ArrowLeft size={17} />
            </button>
          )}

          <h3 className="drawer-title">
            {activeSubView === "overview" && "Group Info"}
            {activeSubView === "media" && "Media, Links and Files"}
            {activeSubView === "members" && `Members (${memberCount})`}
            {activeSubView === "activity" && isAdmin && "Group Activity"}
            {activeSubView === "settings" && "Group Settings"}
          </h3>
        </div>

        <button
          type="button"
          className="drawer-close-btn"
          onClick={onClose}
          aria-label="Close group info"
        >
          <X size={18} />
        </button>
      </div>

      {/* Drawer Content Body */}
      <div className="drawer-scroll-body">
        {/* ==============================================================
            1. MAIN OVERVIEW
            ============================================================== */}
        {activeSubView === "overview" && (
          <div className="drawer-overview-container">
            {/* A. Group Identity Section + Subtle Monochrome Wave */}
            <div className="group-profile-card">
              <div className="drawer-identity-wave" aria-hidden="true">
                <svg viewBox="0 0 360 180" preserveAspectRatio="none" fill="none">
                  <defs>
                    <linearGradient id="gi-wave-fill-1" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0%" stopColor="#26262B" stopOpacity="0.45" />
                      <stop offset="55%" stopColor="#1B1B1F" stopOpacity="0.32" />
                      <stop offset="100%" stopColor="#0F0F0F" stopOpacity="0" />
                    </linearGradient>
                    <linearGradient id="gi-wave-rim-1" x1="0" y1="0" x2="1" y2="0">
                      <stop offset="0%" stopColor="#52525B" stopOpacity="0.05" />
                      <stop offset="30%" stopColor="#63636E" stopOpacity="0.32" />
                      <stop offset="68%" stopColor="#52525B" stopOpacity="0.26" />
                      <stop offset="100%" stopColor="#3F3F46" stopOpacity="0.05" />
                    </linearGradient>
                    <linearGradient id="gi-wave-rim-2" x1="0" y1="0" x2="1" y2="0">
                      <stop offset="0%" stopColor="#3F3F46" stopOpacity="0.02" />
                      <stop offset="50%" stopColor="#52525B" stopOpacity="0.22" />
                      <stop offset="100%" stopColor="#27272A" stopOpacity="0.02" />
                    </linearGradient>
                  </defs>
                  <path
                    d="M-10,118 C65,78 145,134 235,96 C290,72 330,48 370,22 L370,180 L-10,180 Z"
                    fill="url(#gi-wave-fill-1)"
                  />
                  <path
                    d="M-10,118 C65,78 145,134 235,96 C290,72 330,48 370,22"
                    stroke="url(#gi-wave-rim-1)"
                    strokeWidth="1.25"
                  />
                  <path
                    d="M-10,136 C85,104 170,148 265,112 C310,95 340,78 370,62"
                    stroke="url(#gi-wave-rim-2)"
                    strokeWidth="1"
                  />
                </svg>
              </div>

              <div className="group-identity-inner">
                <div className="group-large-avatar" aria-hidden="true">
                  <Folder size={26} strokeWidth={2} />
                </div>

                <h2 className="group-profile-name" title={group.name}>
                  {group.name}
                </h2>

                {group.description ? (
                  <p className="group-profile-description">{group.description}</p>
                ) : null}

                <div className="group-identity-badges">
                  <span className="group-members-count-pill">
                    <Users size={13} aria-hidden="true" />
                    <span>
                      {memberCount} {memberCount === 1 ? "Member" : "Members"}
                    </span>
                  </span>
                </div>
              </div>
            </div>

            <div className="drawer-overview-sections">
              {/* B. Permanent Invitation Code */}
              <section className="group-invite-section" aria-label="Permanent Invitation Code">
                <div className="invite-section-header">
                  <Link2 size={14} className="invite-header-icon" aria-hidden="true" />
                  <span>
                    <strong>Invitation Code</strong>{" "}
                    <span className="invite-perm-muted">(Permanent)</span>
                  </span>
                </div>

                <div
                  className="invite-code-pill-box"
                  onClick={handleCopyCode}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      handleCopyCode();
                    }
                  }}
                  title="Click to copy code"
                  aria-label={`Copy permanent invitation code ${group.inviteCode}`}
                >
                  <span className="invite-code-text">{spacedInviteCode}</span>
                  <span className="invite-code-inline-copy" aria-hidden="true">
                    {copiedCode ? <Check size={15} /> : <Copy size={15} />}
                  </span>
                </div>

                <div className="invite-actions-row">
                  <button
                    type="button"
                    className={`btn-drawer-invite ${copiedCode ? "success" : ""}`}
                    onClick={handleCopyCode}
                  >
                    {copiedCode ? <Check size={14} /> : <Copy size={14} />}
                    <span>{copiedCode ? "Copied!" : "Copy Code"}</span>
                  </button>

                  <button
                    type="button"
                    className="btn-drawer-invite primary"
                    onClick={handleShareLink}
                  >
                    {copiedLink ? <Check size={14} /> : <Share2 size={14} />}
                    <span>{copiedLink ? "Link Copied!" : "Share Link"}</span>
                  </button>
                </div>
              </section>

              {/* C. Group Resources */}
              <div className="drawer-section-block">
                <div className="drawer-section-heading">
                  <Layers size={14} aria-hidden="true" />
                  <span>Group Resources</span>
                </div>

                <div className="drawer-nav-sections">
                  <button
                    type="button"
                    className="drawer-nav-row"
                    onClick={() => setActiveSubView("media")}
                  >
                    <div className="nav-row-left">
                      <span className="nav-row-icon-box" aria-hidden="true">
                        <Folder size={17} />
                      </span>
                      <div className="nav-row-copy">
                        <strong>Media, Links and Files</strong>
                        <small>Browse shared group resources</small>
                      </div>
                    </div>
                    <div className="nav-row-right">
                      <span className="nav-count-badge">{files.length}</span>
                      <ChevronRight size={15} className="nav-row-chevron" aria-hidden="true" />
                    </div>
                  </button>

                  <button
                    type="button"
                    className="drawer-nav-row"
                    onClick={() => setActiveSubView("members")}
                  >
                    <div className="nav-row-left">
                      <span className="nav-row-icon-box" aria-hidden="true">
                        <Users size={17} />
                      </span>
                      <div className="nav-row-copy">
                        <strong>Members</strong>
                        <small>View group members and roles</small>
                      </div>
                    </div>
                    <div className="nav-row-right">
                      <span className="nav-count-badge">{memberCount}</span>
                      <ChevronRight size={15} className="nav-row-chevron" aria-hidden="true" />
                    </div>
                  </button>

                  {/* Group Activity: Admin Only (completely omitted for regular members) */}
                  {isAdmin && (
                    <button
                      type="button"
                      className="drawer-nav-row"
                      onClick={() => setActiveSubView("activity")}
                    >
                      <div className="nav-row-left">
                        <span className="nav-row-icon-box" aria-hidden="true">
                          <Activity size={17} />
                        </span>
                        <div className="nav-row-copy">
                          <strong>Group Activity</strong>
                          <small>Recent uploads and group events</small>
                        </div>
                      </div>
                      <div className="nav-row-right">
                        <ChevronRight size={15} className="nav-row-chevron" aria-hidden="true" />
                      </div>
                    </button>
                  )}
                </div>
              </div>

              {/* D. Management Section */}
              <div className="drawer-section-block">
                <div className="drawer-section-heading">
                  <Settings size={14} aria-hidden="true" />
                  <span>Management</span>
                </div>

                <div className="drawer-nav-sections">
                  <button
                    type="button"
                    className="drawer-nav-row"
                    onClick={() => setActiveSubView("settings")}
                  >
                    <div className="nav-row-left">
                      <span className="nav-row-icon-box" aria-hidden="true">
                        <Settings size={17} />
                      </span>
                      <div className="nav-row-copy">
                        <strong>Group Settings</strong>
                        <small>Manage group preferences and details</small>
                      </div>
                    </div>
                    <div className="nav-row-right">
                      <ChevronRight size={15} className="nav-row-chevron" aria-hidden="true" />
                    </div>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ==============================================================
            2. MEMBERS SUBVIEW
            ============================================================== */}
        {activeSubView === "members" && (
          <div className="drawer-subview-pad">
            <div className="members-subview-header">
              <span className="members-count-label">
                {memberCount} {memberCount === 1 ? "member" : "members"} in this group
              </span>
            </div>

            {loadingMembers ? (
              <div className="drawer-loading">
                <div className="spinner" />
                <span>Loading members...</span>
              </div>
            ) : members.length === 0 ? (
              <div className="drawer-empty-state">
                <p>No members found</p>
              </div>
            ) : (
              <div className="drawer-members-list">
                {members.map((m) => {
                  const mId = m.userId || m._id || m.memberId;
                  const isUserAdmin = m.role === "admin";
                  const isCurrent = currentUser?.id === mId || currentUser?._id === mId;
                  const uploadCount = memberFileCounts[mId] || 0;

                  return (
                    <div
                      key={mId}
                      className="drawer-member-card"
                      onClick={() => {
                        if (onSelectMemberFilter) {
                          onSelectMemberFilter({ id: mId, name: m.name, avatar: m.avatar });
                          onClose();
                        }
                      }}
                      title={`Click to view files uploaded by ${m.name}`}
                    >
                      <Avatar name={m.name} avatarUrl={m.avatar} size={36} />

                      <div className="member-card-content">
                        <div className="member-name-row">
                          <strong className="member-full-name">{m.name}</strong>
                          {isUserAdmin && <span className="member-role-badge">Admin</span>}
                          {isCurrent && <span className="member-you-badge">You</span>}
                        </div>

                        <div className="member-submeta-row">
                          <span>
                            {uploadCount} {uploadCount === 1 ? "file" : "files"}
                          </span>
                          <span>·</span>
                          <span>Joined {formatCardTime(m.joinedAt)}</span>
                        </div>
                      </div>

                      {isAdmin && !isCurrent && !isUserAdmin && (
                        <button
                          type="button"
                          className="member-remove-btn"
                          title="Remove member from group"
                          aria-label={`Remove ${m.name}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleRemoveMember(mId, m.name);
                          }}
                        >
                          <X size={14} />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ==============================================================
            3. MEDIA, LINKS & FILES SUBVIEW
            ============================================================== */}
        {activeSubView === "media" && (
          <div className="drawer-subview-pad">
            <span className="media-count-label">{files.length} items shared</span>

            {files.length === 0 ? (
              <div className="drawer-empty-state">
                <p>No files shared in this group yet</p>
              </div>
            ) : (
              <div className="drawer-files-quick-list">
                {files.map((file) => {
                  const fileId = file.id || file._id;
                  const { label, bg, color } = getFileCategoryInfo(
                    file.originalName,
                    file.mimeType
                  );

                  return (
                    <div
                      key={fileId}
                      className="drawer-file-item"
                      onClick={() => onPreviewFile(file)}
                    >
                      <span
                        className="drawer-file-badge"
                        style={{ backgroundColor: bg, color: color }}
                      >
                        {label}
                      </span>
                      <div className="drawer-file-info">
                        <strong className="file-name" title={file.originalName}>
                          {file.originalName}
                        </strong>
                        <small>
                          {file.size} · {file.uploadedBy?.name}
                        </small>
                      </div>
                      <ChevronRight size={14} />
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ==============================================================
            4. GROUP ACTIVITY SUBVIEW (Admin Only)
            ============================================================== */}
        {activeSubView === "activity" && isAdmin && (
          <div className="drawer-subview-pad">
            {loadingActivity ? (
              <div className="drawer-loading">
                <div className="spinner" />
                <span>Loading activity...</span>
              </div>
            ) : activityError ? (
              <div className="drawer-empty-state">
                <p>{activityError}</p>
              </div>
            ) : activities.length === 0 ? (
              <div className="drawer-empty-state">
                <p>No recent activity in this group</p>
              </div>
            ) : (
              <div className="drawer-activity-timeline">
                {activities.map((act) => (
                  <div key={act._id} className="drawer-activity-item">
                    <div className="activity-icon-node" aria-hidden="true">
                      <Activity size={14} />
                    </div>
                    <div className="activity-details">
                      <p className="activity-text">
                        <strong>{act.userId?.name || "Member"}</strong>{" "}
                        {act.action === "uploaded_file" && "uploaded"}
                        {act.action === "joined_group" && "joined the group"}
                        {act.action === "created_group" && "created the group"}
                        {act.action === "deleted_file" && "deleted a file"}{" "}
                        {act.fileId?.originalName ? (
                          <span className="activity-filename">"{act.fileId.originalName}"</span>
                        ) : (
                          ""
                        )}
                      </p>
                      <span className="activity-timestamp">{formatCardTime(act.createdAt)}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ==============================================================
            5. GROUP SETTINGS SUBVIEW
            ============================================================== */}
        {activeSubView === "settings" && (
          <div className="drawer-subview-pad drawer-settings-view">
            {settingsMessage && (
              <div
                className={`drawer-msg-banner ${
                  settingsMessage.includes("success") ? "success" : "error"
                }`}
              >
                {settingsMessage}
              </div>
            )}

            <form onSubmit={handleSaveSettings}>
              <div className="form-group">
                <label>Group Name</label>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  disabled={!isAdmin || isSavingSettings}
                  required
                />
              </div>

              <div className="form-group">
                <label>Group Description</label>
                <textarea
                  rows={3}
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                  disabled={!isAdmin || isSavingSettings}
                  placeholder="What is this group for?"
                />
              </div>

              <div className="form-group">
                <label>Permanent Invite Code</label>
                <div className="code-read-only-box">
                  <code>{group.inviteCode}</code>
                  <span className="badge-immutable">Immutable</span>
                </div>
                <small style={{ color: "#8E8E95", marginTop: 4, display: "block" }}>
                  This invitation code is permanent and can never be changed.
                </small>
              </div>

              {isAdmin && (
                <button
                  type="submit"
                  className="btn-drawer-settings-save"
                  disabled={isSavingSettings || !editName.trim()}
                >
                  {isSavingSettings ? "Saving..." : "Save Group Settings"}
                </button>
              )}
            </form>

            {/* Danger Zone at the bottom of Group Settings */}
            {isAdmin && (
              <div className="settings-danger-section">
                <span className="danger-heading">Danger Zone</span>
                <p className="danger-subtext">
                  Deleting this group permanently removes all uploaded files, member memberships,
                  and shared data.
                </p>
                <button
                  type="button"
                  className="btn-danger-block"
                  onClick={onDeleteGroupClick}
                >
                  <Trash2 size={15} />
                  <span>Delete Group</span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
