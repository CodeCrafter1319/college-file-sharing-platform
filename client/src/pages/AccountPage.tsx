import React, { useState, useEffect, useRef } from "react";
import {
  ArrowLeft,
  Bell,
  HelpCircle,
  AlertTriangle,
  Eye,
  EyeOff,
  X,
} from "lucide-react";
import {
  api,
  User,
  NotificationPreferences,
  setAuthToken,
  setUserInfo,
} from "../services/api";
import { Icon, Avatar } from "../components/Icons";
import { NotificationsModal } from "../components/Modals";
import { useToast } from "../components/Toast/ToastContext";
import { useThrottledCallback } from "../utils/timing";
import {
  invalidateUserAvatarCache,
  notifyAvatarUpdatedAcrossTabs,
} from "../utils/avatarCache";
import { AccountSidebar, AccountTab } from "../components/account/AccountSidebar";
import { ProfileSection } from "../components/account/ProfileSection";
import { SecuritySection } from "../components/account/SecuritySection";
import { NotificationsSection } from "../components/account/NotificationsSection";
import { AccountManagementSection } from "../components/account/AccountManagementSection";

interface AccountPageProps {
  user: User | null;
  onUpdateUser: (user: User) => void;
  onLogout: () => void;
  onBackToFiles: () => void;
}

const DEFAULT_PREFS: NotificationPreferences = {
  newFileUploaded: true,
  groupAnnouncements: true,
  addedToGroup: true,
  emailNotifications: false,
};

function mergeUserPreserveFlags(prev: User | null, next: User): User {
  return {
    ...next,
    googleLinked: next.googleLinked ?? prev?.googleLinked,
    authProvider: next.authProvider ?? prev?.authProvider,
  };
}

export function AccountPage({
  user,
  onUpdateUser,
  onLogout,
  onBackToFiles,
}: AccountPageProps) {
  const { showToast } = useToast();
  const [activeTab, setActiveTab] = useState<AccountTab>("profile");
  const [accountUser, setAccountUser] = useState<User | null>(user);
  const [isLoadingAccount, setIsLoadingAccount] = useState(true);

  // Header Popover / Modal State
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const helpMenuRef = useRef<HTMLDivElement>(null);

  // Profile Picture State
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [pendingAvatarFile, setPendingAvatarFile] = useState<File | null>(null);
  const [avatarPreviewUrl, setAvatarPreviewUrl] = useState<string | null>(null);
  const [avatarBusy, setAvatarBusy] = useState(false);

  // Personal Info State
  const [fullName, setFullName] = useState(user?.name || "");
  const [savingName, setSavingName] = useState(false);

  // Change Email (OTP) State
  const [changeEmailOpen, setChangeEmailOpen] = useState(false);
  const [emailStep, setEmailStep] = useState<"input" | "otp">("input");
  const [newEmail, setNewEmail] = useState("");
  const [emailOtp, setEmailOtp] = useState("");
  const [emailBusy, setEmailBusy] = useState(false);

  // Change Password State
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [googleLinkBusy, setGoogleLinkBusy] = useState(false);
  const [sessionBusy, setSessionBusy] = useState(false);

  // Notification Preferences State
  const [prefs, setPrefs] = useState<NotificationPreferences>(
    user?.notificationPreferences || DEFAULT_PREFS
  );
  const [prefsBusyKey, setPrefsBusyKey] = useState<string | null>(null);

  // Delete Account Modal State
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState("");
  const [showDeletePw, setShowDeletePw] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  // Load fresh user record from backend on mount
  useEffect(() => {
    let active = true;
    setIsLoadingAccount(true);
    api
      .getMe()
      .then((fresh) => {
        if (!active) return;
        setAccountUser(fresh);
        setFullName(fresh.name || "");
        setPrefs(fresh.notificationPreferences || DEFAULT_PREFS);
        onUpdateUser(fresh);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setIsLoadingAccount(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Clean up object URL for avatar preview
  useEffect(() => {
    return () => {
      if (avatarPreviewUrl) URL.revokeObjectURL(avatarPreviewUrl);
    };
  }, [avatarPreviewUrl]);

  // Close Help popover on click outside or Escape
  useEffect(() => {
    if (!helpOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (helpMenuRef.current && !helpMenuRef.current.contains(e.target as Node)) {
        setHelpOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setHelpOpen(false);
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, [helpOpen]);

  const showFeedback = (type: "success" | "error", text: string) => {
    showToast({ type, title: text });
  };

  const syncUpdatedUser = (nextUser: User) => {
    const mergedUser = mergeUserPreserveFlags(accountUser, nextUser);
    setAccountUser(mergedUser);
    onUpdateUser(mergedUser);
    setUserInfo(mergedUser);
    return mergedUser;
  };

  // 1. Profile Picture Selection & Upload
  const handleAvatarFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp", "image/gif"].includes(file.type)) {
      showFeedback("error", "Please choose a JPG, PNG, WebP, or GIF image.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      showFeedback("error", "Profile picture must be 5 MB or smaller.");
      return;
    }
    if (avatarPreviewUrl) URL.revokeObjectURL(avatarPreviewUrl);
    setPendingAvatarFile(file);
    setAvatarPreviewUrl(URL.createObjectURL(file));
  };

  const handleSaveAvatar = async () => {
    if (!pendingAvatarFile) return;
    setAvatarBusy(true);
    try {
      const uid = accountUser?.id || accountUser?._id || "";
      if (uid) await invalidateUserAvatarCache(uid);
      const res = await api.uploadAvatar(pendingAvatarFile);
      syncUpdatedUser(res.user);
      const updatedUid = res.user?.id || res.user?._id || uid;
      if (updatedUid) notifyAvatarUpdatedAcrossTabs(updatedUid);
      setPendingAvatarFile(null);
      setAvatarPreviewUrl(null);
      showFeedback("success", res.message || "Profile picture updated.");
    } catch (err: any) {
      showFeedback("error", err.message || "Failed to upload profile picture.");
    } finally {
      setAvatarBusy(false);
    }
  };

  const handleRemoveAvatar = async () => {
    setAvatarBusy(true);
    try {
      const uid = accountUser?.id || accountUser?._id || "";
      if (uid) await invalidateUserAvatarCache(uid);
      const res = await api.removeAvatar();
      syncUpdatedUser(res.user);
      const updatedUid = res.user?.id || res.user?._id || uid;
      if (updatedUid) notifyAvatarUpdatedAcrossTabs(updatedUid);
      setPendingAvatarFile(null);
      setAvatarPreviewUrl(null);
      showFeedback("success", "Profile picture removed.");
    } catch (err: any) {
      showFeedback("error", err.message || "Failed to remove profile picture.");
    } finally {
      setAvatarBusy(false);
    }
  };

  // 2. Save Full Name
  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = fullName.trim();
    if (trimmed.length < 2 || trimmed.length > 60) {
      showFeedback("error", "Full name must be between 2 and 60 characters.");
      return;
    }
    setSavingName(true);
    try {
      const res = await api.updateProfile({ name: trimmed });
      setAuthToken(res.token);
      const merged = syncUpdatedUser(res.user);
      setUserInfo(merged);
      showFeedback("success", "Personal information saved.");
    } catch (err: any) {
      showFeedback("error", err.message || "Failed to save full name.");
    } finally {
      setSavingName(false);
    }
  };

  // 3. Change Email (Reuses existing OTP verification endpoints)
  const handleRequestEmailOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newEmail.trim().toLowerCase();
    if (!trimmed || !/^\S+@\S+\.\S+$/.test(trimmed)) {
      showFeedback("error", "Please enter a valid email address.");
      return;
    }
    setEmailBusy(true);
    try {
      const res = await api.requestEmailChange(trimmed);
      setEmailStep("otp");
      showFeedback("success", res.message);
    } catch (err: any) {
      showFeedback("error", err.message || "Could not send verification code.");
    } finally {
      setEmailBusy(false);
    }
  };

  const handleVerifyEmailOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (emailOtp.trim().length !== 6) {
      showFeedback("error", "Please enter the 6-digit verification code.");
      return;
    }
    setEmailBusy(true);
    try {
      const res = await api.verifyEmailChange(newEmail.trim().toLowerCase(), emailOtp.trim());
      setAuthToken(res.token);
      const merged = syncUpdatedUser(res.user);
      setUserInfo(merged);
      setChangeEmailOpen(false);
      setEmailStep("input");
      setNewEmail("");
      setEmailOtp("");
      showFeedback("success", res.message);
    } catch (err: any) {
      showFeedback("error", err.message || "Invalid or expired verification code.");
    } finally {
      setEmailBusy(false);
    }
  };

  // 4. Change Password
  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentPassword || !newPassword || !confirmPassword) {
      showFeedback("error", "Please fill in all password fields.");
      return;
    }
    if (newPassword !== confirmPassword) {
      showFeedback("error", "New password and confirmation do not match.");
      return;
    }
    if (
      newPassword.length < 8 ||
      !/[A-Z]/.test(newPassword) ||
      !/[a-z]/.test(newPassword) ||
      !/[0-9]/.test(newPassword)
    ) {
      showFeedback(
        "error",
        "New password must be at least 8 characters with uppercase, lowercase, and a number."
      );
      return;
    }
    setPasswordBusy(true);
    try {
      const res = await api.changePassword({ currentPassword, newPassword, confirmPassword });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      showFeedback("success", res.message);
    } catch (err: any) {
      showFeedback("error", err.message || "Failed to update password.");
    } finally {
      setPasswordBusy(false);
    }
  };

  // 5. Logout From All Devices (throttled)
  const handleLogoutAll = useThrottledCallback(async () => {
    setSessionBusy(true);
    try {
      await api.logoutAllDevices();
      onLogout();
    } catch (err: any) {
      showFeedback("error", err.message || "Failed to sign out from all devices.");
      setSessionBusy(false);
    }
  }, 1000);

  // 6. Toggle Notification Preference (throttled)
  const handleTogglePref = useThrottledCallback(async (key: keyof NotificationPreferences) => {
    const previous = prefs;
    const updated = { ...prefs, [key]: !prefs[key] };
    setPrefs(updated);
    setPrefsBusyKey(key);
    try {
      const res = await api.updateNotificationPreferences(updated);
      const merged = syncUpdatedUser(res.user);
      setUserInfo(merged);
      showFeedback("success", "Notification preferences saved.");
    } catch (err: any) {
      setPrefs(previous);
      showFeedback("error", err.message || "Failed to save notification preference.");
    } finally {
      setPrefsBusyKey(null);
    }
  }, 400);

  // 7. Delete Account
  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deletePassword) {
      setDeleteError("Please enter your password to confirm deletion.");
      return;
    }
    setDeleteBusy(true);
    setDeleteError("");
    try {
      await api.deleteAccount(deletePassword);
      onLogout();
    } catch (err: any) {
      setDeleteError(err.message || "Failed to delete account.");
      setDeleteBusy(false);
    }
  };

  const formattedCreatedDate = accountUser?.createdAt
    ? new Date(accountUser.createdAt).toLocaleDateString("en-GB", {
        day: "numeric",
        month: "long",
        year: "numeric",
      })
    : "—";

  const displayedAvatar = avatarPreviewUrl || accountUser?.avatar || "";

  return (
    <div className="account-page-root">
      {/* Subtle dark ambient bottom wave behind workspace */}
      <div className="account-page-bg-wave" aria-hidden="true">
        <svg viewBox="0 0 1440 260" preserveAspectRatio="none" fill="none">
          <defs>
            <linearGradient id="acct-page-wave" x1="0.5" y1="0" x2="0.5" y2="1">
              <stop offset="0%" stopColor="#26262C" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#0B0B0B" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path
            d="M0,190 C320,245 640,120 980,155 C1180,175 1320,135 1440,115 L1440,260 L0,260 Z"
            fill="url(#acct-page-wave)"
          />
        </svg>
      </div>

      {/* Shared Compact Top Header */}
      <header className="account-top-header">
        <div className="account-header-left">
          <button type="button" className="btn-account-back" onClick={onBackToFiles}>
            <ArrowLeft size={16} />
            <span>Back to Files</span>
          </button>

          <div className="account-header-divider" aria-hidden="true" />

          <a
            href="/app"
            className="account-brand-link"
            onClick={(e) => {
              e.preventDefault();
              onBackToFiles();
            }}
          >
            <Icon name="folder" size={20} className="account-brand-folder-svg" />
            <span className="account-brand-name">FileShare</span>
          </a>
        </div>

        <div className="account-header-right">
          <button
            type="button"
            className="account-header-icon-btn"
            aria-label="Notifications"
            title="Notifications"
            onClick={() => setNotificationsOpen(true)}
          >
            <Bell size={17} />
          </button>

          <div className="account-help-wrap" ref={helpMenuRef}>
            <button
              type="button"
              className="account-header-icon-btn"
              aria-label="Account Settings Help"
              aria-expanded={helpOpen}
              title="Account Help"
              onClick={() => setHelpOpen((v) => !v)}
            >
              <HelpCircle size={17} />
            </button>

            {helpOpen && (
              <div className="account-help-popover" role="dialog" aria-label="Account Settings Help">
                <strong>Account Settings Guide</strong>
                <ul>
                  <li>Update your display name, photo, or verified email under Profile.</li>
                  <li>Manage password updates, Google linking, and device sessions under Security.</li>
                  <li>Notification toggle changes save automatically.</li>
                  <li>Account deletion preserves shared group files and transfers owned multi-member groups.</li>
                </ul>
              </div>
            )}
          </div>

          <button
            type="button"
            className="account-header-avatar-btn"
            onClick={() => setActiveTab("profile")}
            title={accountUser?.name || "Profile"}
            aria-label="Go to Profile section"
          >
            <Avatar name={accountUser?.name} avatarUrl={accountUser?.avatar} size={32} />
          </button>
        </div>
      </header>

      {/* Main Two-Column Centered Workspace */}
      <div className="account-workspace-shell">
        <div className="account-layout-container">
          <AccountSidebar activeTab={activeTab} onSelectTab={setActiveTab} />

          <main className="account-content-area">
            <div className="account-content-inner">
              {/* Shared Section Header */}
              <div className="account-main-heading">
                <h1>Account Settings</h1>
                <p>Manage your profile, security, notifications and account preferences.</p>
              </div>

              {isLoadingAccount && !accountUser ? (
                <div className="account-card account-loading-card">
                  <div className="spinner" />
                  <p className="text-muted">Loading account details...</p>
                </div>
              ) : (
                <>
                  {activeTab === "profile" && (
                    <ProfileSection
                      accountUser={accountUser}
                      displayedAvatar={displayedAvatar}
                      formattedCreatedDate={formattedCreatedDate}
                      fileInputRef={fileInputRef}
                      pendingAvatarFile={pendingAvatarFile}
                      avatarBusy={avatarBusy}
                      onAvatarFileSelect={handleAvatarFileSelect}
                      onSaveAvatar={handleSaveAvatar}
                      onCancelAvatar={() => {
                        setPendingAvatarFile(null);
                        setAvatarPreviewUrl(null);
                      }}
                      onRemoveAvatar={handleRemoveAvatar}
                      fullName={fullName}
                      onFullNameChange={setFullName}
                      savingName={savingName}
                      onSaveName={handleSaveName}
                      onResetName={() => setFullName(accountUser?.name || "")}
                      changeEmailOpen={changeEmailOpen}
                      onToggleChangeEmail={() => {
                        setChangeEmailOpen((v) => !v);
                        setEmailStep("input");
                        setNewEmail("");
                        setEmailOtp("");
                      }}
                      emailStep={emailStep}
                      onEmailStepBack={() => setEmailStep("input")}
                      newEmail={newEmail}
                      onNewEmailChange={setNewEmail}
                      emailOtp={emailOtp}
                      onEmailOtpChange={setEmailOtp}
                      emailBusy={emailBusy}
                      onRequestEmailOtp={handleRequestEmailOtp}
                      onVerifyEmailOtp={handleVerifyEmailOtp}
                    />
                  )}

                  {activeTab === "security" && (
                    <SecuritySection
                      accountUser={accountUser}
                      currentPassword={currentPassword}
                      onCurrentPasswordChange={setCurrentPassword}
                      newPassword={newPassword}
                      onNewPasswordChange={setNewPassword}
                      confirmPassword={confirmPassword}
                      onConfirmPasswordChange={setConfirmPassword}
                      passwordBusy={passwordBusy}
                      onChangePassword={handleChangePassword}
                      googleLinkBusy={googleLinkBusy}
                      onGoogleCredential={async (idToken) => {
                        setGoogleLinkBusy(true);
                        try {
                          const res = await api.linkGoogleAccount(idToken);
                          setAuthToken(res.token);
                          setUserInfo(res.user);
                          setAccountUser(res.user);
                          setFullName(res.user.name || "");
                          onUpdateUser(res.user);
                          showFeedback(
                            "success",
                            res.message || "Google account linked and profile synced!"
                          );
                        } catch (err: any) {
                          showFeedback("error", err.message || "Failed to link Google account.");
                        } finally {
                          setGoogleLinkBusy(false);
                        }
                      }}
                      onGoogleError={(msg) => showFeedback("error", msg)}
                      sessionBusy={sessionBusy}
                      onLogout={onLogout}
                      onLogoutAll={handleLogoutAll}
                    />
                  )}

                  {activeTab === "notifications" && (
                    <NotificationsSection
                      prefs={prefs}
                      prefsBusyKey={prefsBusyKey}
                      onTogglePref={handleTogglePref}
                    />
                  )}

                  {activeTab === "account" && (
                    <AccountManagementSection
                      accountUser={accountUser}
                      formattedCreatedDate={formattedCreatedDate}
                      onLogout={onLogout}
                      onOpenDeleteModal={() => {
                        setDeleteModalOpen(true);
                        setDeletePassword("");
                        setShowDeletePw(false);
                        setDeleteError("");
                      }}
                    />
                  )}
                </>
              )}
            </div>
          </main>
        </div>
      </div>

      {/* Existing Notifications Modal */}
      <NotificationsModal
        isOpen={notificationsOpen}
        onClose={() => setNotificationsOpen(false)}
      />

      {/* Delete Account Confirmation Dialog */}
      {deleteModalOpen && (
        <div
          className="modal-overlay"
          onClick={() => !deleteBusy && setDeleteModalOpen(false)}
        >
          <div
            className="modal-card"
            style={{ maxWidth: 460 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <div className="modal-title-wrap">
                <div className="modal-icon-badge danger">
                  <AlertTriangle size={18} />
                </div>
                <div>
                  <h3 style={{ color: "#EF4444" }}>Delete Account Permanently</h3>
                  <p>This action cannot be undone</p>
                </div>
              </div>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setDeleteModalOpen(false)}
                disabled={deleteBusy}
                aria-label="Close delete confirmation"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleDeleteAccount}>
              <p className="delete-modal-warning-text">
                Deleting your account removes your personal profile, avatar, and group memberships.
                Shared files in your groups remain accessible to other members, and ownership of any
                shared group you created will be transferred to another member.
              </p>

              {deleteError && <div className="modal-error-banner">{deleteError}</div>}

              <div className="form-group">
                <label htmlFor="delete-confirm-pw">Confirm Password *</label>
                <div className="account-input-with-icon has-trailing delete-pw-field">
                  <input
                    id="delete-confirm-pw"
                    type={showDeletePw ? "text" : "password"}
                    value={deletePassword}
                    onChange={(e) => setDeletePassword(e.target.value)}
                    placeholder="Enter your current password"
                    required
                  />
                  <button
                    type="button"
                    className="account-password-toggle-btn"
                    onClick={() => setShowDeletePw((v) => !v)}
                    aria-label={showDeletePw ? "Hide password" : "Show password"}
                  >
                    {showDeletePw ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </div>

              <div className="modal-footer">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setDeleteModalOpen(false)}
                  disabled={deleteBusy}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-danger"
                  disabled={deleteBusy || !deletePassword}
                >
                  {deleteBusy ? "Deleting..." : "Permanently Delete"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
