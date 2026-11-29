import React, { useState, useEffect, useRef } from "react";
import {
  ArrowLeft,
  User as UserIcon,
  Shield,
  Bell,
  Settings,
  Camera,
  Trash2,
  CheckCircle2,
  LogOut,
  Mail,
  Lock,
  AlertTriangle,
  Check,
  X,
} from "lucide-react";
import {
  api,
  User,
  NotificationPreferences,
  setAuthToken,
  setUserInfo,
} from "../services/api";
import { Avatar } from "../components/Icons";
import { GoogleAuthButton } from "../components/GoogleAuthButton";
import { useToast } from "../components/Toast/ToastContext";
import { useThrottledCallback } from "../utils/timing";

type AccountTab = "profile" | "security" | "notifications" | "account";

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

  // Global Feedback Banners
  const [successMsg, setSuccessMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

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
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  // Load fresh user record from MongoDB on mount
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

  const showFeedback = (type: "success" | "error", text: string) => {
    setSuccessMsg("");
    setErrorMsg("");
    showToast({
      type,
      title: type === "success" ? "Account updated" : "Action failed",
      message: text,
    });
  };

  const handleTabChange = (tab: AccountTab) => {
    setActiveTab(tab);
    setSuccessMsg("");
    setErrorMsg("");
  };

  // 1. Profile Picture Selection & Upload
  const handleAvatarFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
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
    setErrorMsg("");
  };

  const handleSaveAvatar = async () => {
    if (!pendingAvatarFile) return;
    setAvatarBusy(true);
    try {
      const res = await api.uploadAvatar(pendingAvatarFile);
      setAccountUser(res.user);
      onUpdateUser(res.user);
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
      const res = await api.removeAvatar();
      setAccountUser(res.user);
      onUpdateUser(res.user);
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
      setUserInfo(res.user);
      setAccountUser(res.user);
      onUpdateUser(res.user);
      showFeedback("success", "Personal information saved.");
    } catch (err: any) {
      showFeedback("error", err.message || "Failed to save full name.");
    } finally {
      setSavingName(false);
    }
  };

  // 3. Change Email (Reusing OTP System)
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
      setUserInfo(res.user);
      setAccountUser(res.user);
      onUpdateUser(res.user);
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
    if (newPassword.length < 8 || !/[A-Z]/.test(newPassword) || !/[a-z]/.test(newPassword) || !/[0-9]/.test(newPassword)) {
      showFeedback("error", "New password must be at least 8 characters with uppercase, lowercase, and a number.");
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
    const updated = { ...prefs, [key]: !prefs[key] };
    setPrefs(updated);
    setPrefsBusyKey(key);
    try {
      const res = await api.updateNotificationPreferences(updated);
      setAccountUser(res.user);
      onUpdateUser(res.user);
      setUserInfo(res.user);
      showFeedback("success", "Notification preferences saved.");
    } catch (err: any) {
      // Revert on failure
      setPrefs(prefs);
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
    ? new Date(accountUser.createdAt).toLocaleDateString(undefined, {
        year: "numeric",
        month: "long",
        day: "numeric",
      })
    : "—";

  const displayedAvatar = avatarPreviewUrl || accountUser?.avatar || "";

  return (
    <div className="account-page-root">
      {/* Top Bar */}
      <header className="account-top-header">
        <div className="account-header-left">
          <button type="button" className="btn-account-back" onClick={onBackToFiles}>
            <ArrowLeft size={16} />
            <span>Back to Files</span>
          </button>
          <div className="account-header-title-wrap">
            <h1>Account Settings</h1>
            <span>Manage your FileShare profile, security, and preferences</span>
          </div>
        </div>
        <div className="account-header-user">
          <Avatar name={accountUser?.name} avatarUrl={accountUser?.avatar} size={32} />
          <div className="account-header-user-meta">
            <strong>{accountUser?.name || "User"}</strong>
            <small>{accountUser?.email}</small>
          </div>
        </div>
      </header>

      {/* Main Two-Panel Layout */}
      <div className="account-layout-container">
        {/* Left Panel */}
        <aside className="account-sidebar-nav" aria-label="Account sections">
          <div className="account-sidebar-label">SETTINGS</div>
          <button
            type="button"
            className={`account-nav-item ${activeTab === "profile" ? "active" : ""}`}
            onClick={() => handleTabChange("profile")}
          >
            <UserIcon size={16} />
            <span>Profile</span>
          </button>
          <button
            type="button"
            className={`account-nav-item ${activeTab === "security" ? "active" : ""}`}
            onClick={() => handleTabChange("security")}
          >
            <Shield size={16} />
            <span>Security</span>
          </button>
          <button
            type="button"
            className={`account-nav-item ${activeTab === "notifications" ? "active" : ""}`}
            onClick={() => handleTabChange("notifications")}
          >
            <Bell size={16} />
            <span>Notifications</span>
          </button>
          <button
            type="button"
            className={`account-nav-item ${activeTab === "account" ? "active" : ""}`}
            onClick={() => handleTabChange("account")}
          >
            <Settings size={16} />
            <span>Account Management</span>
          </button>
        </aside>

        {/* Right Panel */}
        <main className="account-content-area">
          <div className="account-content-inner">
          {isLoadingAccount && !accountUser ? (
            <div className="account-card">
              <div className="spinner" />
              <p className="text-muted">Loading account details...</p>
            </div>
          ) : (
            <>
              {/* ============================================================
                  1. PROFILE SECTION
                  ============================================================ */}
              {activeTab === "profile" && (
                <div className="account-section-stack">
                  {/* Profile Picture Card */}
                  <section className="account-card">
                    <div className="account-card-head">
                      <h2>Profile Picture</h2>
                      <p>Upload a clean photo for your group avatar. JPG, PNG, WebP, or GIF up to 5 MB.</p>
                    </div>

                    <div className="account-avatar-row">
                      <div className="account-avatar-preview-box">
                        <Avatar
                          name={accountUser?.name}
                          avatarUrl={displayedAvatar}
                          size={72}
                        />
                      </div>

                      <div className="account-avatar-actions">
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept="image/jpeg,image/png,image/webp,image/gif"
                          style={{ display: "none" }}
                          onChange={handleAvatarFileSelect}
                        />
                        <div className="account-btn-row">
                          <button
                            type="button"
                            className="btn-account-secondary"
                            onClick={() => fileInputRef.current?.click()}
                            disabled={avatarBusy}
                          >
                            <Camera size={15} />
                            <span>{accountUser?.avatar ? "Change Picture" : "Upload Picture"}</span>
                          </button>

                          {pendingAvatarFile && (
                            <button
                              type="button"
                              className="btn-account-primary"
                              onClick={handleSaveAvatar}
                              disabled={avatarBusy}
                            >
                              {avatarBusy ? "Saving..." : "Save Picture"}
                            </button>
                          )}

                          {pendingAvatarFile && (
                            <button
                              type="button"
                              className="btn-account-ghost"
                              onClick={() => {
                                setPendingAvatarFile(null);
                                setAvatarPreviewUrl(null);
                              }}
                              disabled={avatarBusy}
                            >
                              Cancel
                            </button>
                          )}

                          {accountUser?.avatar && !pendingAvatarFile && (
                            <button
                              type="button"
                              className="btn-account-ghost danger-text"
                              onClick={handleRemoveAvatar}
                              disabled={avatarBusy}
                            >
                              <Trash2 size={14} />
                              <span>Remove</span>
                            </button>
                          )}
                        </div>
                        {pendingAvatarFile && (
                          <small className="account-hint-text">
                            Previewing "{pendingAvatarFile.name}" — click Save Picture to apply.
                          </small>
                        )}
                      </div>
                    </div>
                  </section>

                  {/* Personal Information Card */}
                  <section className="account-card">
                    <div className="account-card-head">
                      <h2>Personal Information</h2>
                      <p>Update your display name or verify a new email address.</p>
                    </div>

                    <form onSubmit={handleSaveName} className="account-form">
                      <div className="account-field-group">
                        <label htmlFor="account-fullname">Full Name</label>
                        <input
                          id="account-fullname"
                          type="text"
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          placeholder="Enter your full name"
                          maxLength={60}
                          required
                        />
                      </div>

                      <div className="account-field-group">
                        <label>Email Address</label>
                        <div className="account-email-readonly-row">
                          <div className="account-email-display">
                            <Mail size={15} />
                            <span>{accountUser?.email}</span>
                            {accountUser?.isVerified && (
                              <span className="verified-green-badge">
                                <CheckCircle2 size={13} />
                                Verified
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            className="btn-account-secondary"
                            onClick={() => {
                              setChangeEmailOpen((v) => !v);
                              setEmailStep("input");
                              setNewEmail("");
                              setEmailOtp("");
                            }}
                          >
                            {changeEmailOpen ? "Cancel" : "Change Email"}
                          </button>
                        </div>
                      </div>

                      <div className="account-field-group">
                        <label>Account Created Date</label>
                        <div className="account-readonly-value">{formattedCreatedDate}</div>
                      </div>

                      <div className="account-form-actions">
                        <button
                          type="submit"
                          className="btn-account-primary"
                          disabled={savingName || fullName.trim() === (accountUser?.name || "").trim()}
                        >
                          {savingName ? "Saving..." : "Save Changes"}
                        </button>
                      </div>
                    </form>

                    {/* Optional Change Email Flow (Reuses existing OTP system) */}
                    {changeEmailOpen && (
                      <div className="account-subpanel">
                        <h3>Change Verified Email</h3>
                        <p>
                          We will send a 6-digit verification code to your new email address. Your existing
                          email stays active until verification succeeds.
                        </p>

                        {emailStep === "input" ? (
                          <form onSubmit={handleRequestEmailOtp} className="account-inline-form">
                            <input
                              type="email"
                              value={newEmail}
                              onChange={(e) => setNewEmail(e.target.value)}
                              placeholder="Enter new email address"
                              required
                            />
                            <button
                              type="submit"
                              className="btn-account-primary"
                              disabled={emailBusy}
                            >
                              {emailBusy ? "Sending OTP..." : "Send Verification Code"}
                            </button>
                          </form>
                        ) : (
                          <form onSubmit={handleVerifyEmailOtp} className="account-inline-form">
                            <input
                              type="text"
                              inputMode="numeric"
                              maxLength={6}
                              value={emailOtp}
                              onChange={(e) => setEmailOtp(e.target.value.replace(/\D/g, ""))}
                              placeholder="6-digit OTP code"
                              required
                            />
                            <button
                              type="submit"
                              className="btn-account-primary"
                              disabled={emailBusy || emailOtp.length !== 6}
                            >
                              {emailBusy ? "Verifying..." : "Verify & Update Email"}
                            </button>
                            <button
                              type="button"
                              className="btn-account-ghost"
                              onClick={() => setEmailStep("input")}
                              disabled={emailBusy}
                            >
                              Back
                            </button>
                          </form>
                        )}
                      </div>
                    )}
                  </section>
                </div>
              )}

              {/* ============================================================
                  2. SECURITY SECTION
                  ============================================================ */}
              {activeTab === "security" && (
                <div className="account-section-stack">
                  <section className="account-card">
                    <div className="account-card-head">
                      <h2>Change Password</h2>
                      <p>Use a strong password with at least 8 characters, uppercase, lowercase, and a number.</p>
                    </div>

                    <form onSubmit={handleChangePassword} className="account-form">
                      <div className="account-field-group">
                        <label htmlFor="current-pw">Current Password</label>
                        <input
                          id="current-pw"
                          type="password"
                          value={currentPassword}
                          onChange={(e) => setCurrentPassword(e.target.value)}
                          placeholder="Enter current password"
                          required
                        />
                      </div>

                      <div className="account-field-group">
                        <label htmlFor="new-pw">New Password</label>
                        <input
                          id="new-pw"
                          type="password"
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          placeholder="At least 8 characters"
                          required
                        />
                      </div>

                      <div className="account-field-group">
                        <label htmlFor="confirm-pw">Confirm New Password</label>
                        <input
                          id="confirm-pw"
                          type="password"
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder="Re-enter new password"
                          required
                        />
                      </div>

                      <div className="account-form-actions">
                        <button
                          type="submit"
                          className="btn-account-primary"
                          disabled={passwordBusy}
                        >
                          <Lock size={15} />
                          <span>{passwordBusy ? "Updating..." : "Change Password"}</span>
                        </button>
                      </div>
                    </form>
                  </section>

                  <section className="account-card">
                    <div className="account-card-head">
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px" }}>
                        <h2>Google Account</h2>
                        {accountUser?.googleLinked ? (
                          <span className="account-verified-badge" style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}>
                            <CheckCircle2 size={13} /> Linked
                          </span>
                        ) : (
                          <span style={{ fontSize: "12px", color: "#9CA3AF" }}>Not Linked</span>
                        )}
                      </div>
                      <p>
                        Link your Google account ({accountUser?.email}) to sign in with Google and sync your Google name and profile picture.
                      </p>
                    </div>

                    <div style={{ maxWidth: "360px" }}>
                      <GoogleAuthButton
                        mode="link"
                        loading={googleLinkBusy}
                        onCredential={async (idToken) => {
                          setGoogleLinkBusy(true);
                          try {
                            const res = await api.linkGoogleAccount(idToken);
                            setAuthToken(res.token);
                            setUserInfo(res.user);
                            setAccountUser(res.user);
                            setFullName(res.user.name || "");
                            onUpdateUser(res.user);
                            showFeedback("success", res.message || "Google account linked and profile synced!");
                          } catch (err: any) {
                            showFeedback("error", err.message || "Failed to link Google account.");
                          } finally {
                            setGoogleLinkBusy(false);
                          }
                        }}
                        onError={(msg) => showFeedback("error", msg)}
                      />
                    </div>
                  </section>

                  <section className="account-card">
                    <div className="account-card-head">
                      <h2>Session Management</h2>
                      <p>Sign out from this browser or invalidate active tokens across all devices.</p>
                    </div>

                    <div className="account-btn-row">
                      <button
                        type="button"
                        className="btn-account-secondary"
                        onClick={onLogout}
                        disabled={sessionBusy}
                      >
                        <LogOut size={15} />
                        <span>Logout</span>
                      </button>

                      <button
                        type="button"
                        className="btn-account-secondary"
                        onClick={handleLogoutAll}
                        disabled={sessionBusy}
                      >
                        <Shield size={15} />
                        <span>{sessionBusy ? "Signing out..." : "Logout From All Devices"}</span>
                      </button>
                    </div>
                  </section>
                </div>
              )}

              {/* ============================================================
                  3. NOTIFICATIONS SECTION
                  ============================================================ */}
              {activeTab === "notifications" && (
                <div className="account-section-stack">
                  <section className="account-card">
                    <div className="account-card-head">
                      <h2>Notification Preferences</h2>
                      <p>Choose which group updates you want to receive. Changes are saved automatically.</p>
                    </div>

                    <div className="account-toggle-list">
                      <div className="account-toggle-row">
                        <div>
                          <strong>New file uploaded in my groups</strong>
                          <p>Show activity updates when members share new files in your groups.</p>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={prefs.newFileUploaded}
                          className={`account-switch ${prefs.newFileUploaded ? "on" : ""}`}
                          onClick={() => handleTogglePref("newFileUploaded")}
                          disabled={prefsBusyKey === "newFileUploaded"}
                        >
                          <span className="account-switch-thumb" />
                        </button>
                      </div>

                      <div className="account-toggle-row">
                        <div>
                          <strong>New group announcements</strong>
                          <p>Preference saved for group-wide announcement alerts when enabled.</p>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={prefs.groupAnnouncements}
                          className={`account-switch ${prefs.groupAnnouncements ? "on" : ""}`}
                          onClick={() => handleTogglePref("groupAnnouncements")}
                          disabled={prefsBusyKey === "groupAnnouncements"}
                        >
                          <span className="account-switch-thumb" />
                        </button>
                      </div>

                      <div className="account-toggle-row">
                        <div>
                          <strong>Added to a new group</strong>
                          <p>Notify you when you join or are added to a study group.</p>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={prefs.addedToGroup}
                          className={`account-switch ${prefs.addedToGroup ? "on" : ""}`}
                          onClick={() => handleTogglePref("addedToGroup")}
                          disabled={prefsBusyKey === "addedToGroup"}
                        >
                          <span className="account-switch-thumb" />
                        </button>
                      </div>

                      <div className="account-toggle-row">
                        <div>
                          <strong>Email notifications</strong>
                          <p>Preference saved for email digests of important group activity.</p>
                        </div>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={prefs.emailNotifications}
                          className={`account-switch ${prefs.emailNotifications ? "on" : ""}`}
                          onClick={() => handleTogglePref("emailNotifications")}
                          disabled={prefsBusyKey === "emailNotifications"}
                        >
                          <span className="account-switch-thumb" />
                        </button>
                      </div>
                    </div>
                  </section>
                </div>
              )}

              {/* ============================================================
                  4. ACCOUNT MANAGEMENT SECTION
                  ============================================================ */}
              {activeTab === "account" && (
                <div className="account-section-stack">
                  <section className="account-card">
                    <div className="account-card-head">
                      <h2>Account Information</h2>
                      <p>Summary of your FileShare registration and status.</p>
                    </div>

                    <div className="account-info-grid">
                      <div className="account-info-item">
                        <span>Registered Email</span>
                        <strong>{accountUser?.email}</strong>
                      </div>
                      <div className="account-info-item">
                        <span>Account Created</span>
                        <strong>{formattedCreatedDate}</strong>
                      </div>
                      <div className="account-info-item">
                        <span>Account Status</span>
                        <strong className="status-active-text">
                          {accountUser?.isActive !== false ? "Active" : "Deactivated"} ·{" "}
                          {accountUser?.isVerified ? "Verified" : "Unverified"}
                        </strong>
                      </div>
                    </div>

                    <div className="account-form-actions" style={{ marginTop: 20 }}>
                      <button type="button" className="btn-account-secondary" onClick={onLogout}>
                        <LogOut size={15} />
                        <span>Log out</span>
                      </button>
                    </div>
                  </section>

                  {/* Restrained Danger Zone */}
                  <section className="account-card danger-zone">
                    <div className="account-card-head">
                      <h2>Delete Account</h2>
                      <p>
                        Permanently remove your FileShare account. Shared files in collaborative groups are
                        preserved, and ownership of multi-member groups you created is transferred to another
                        member.
                      </p>
                    </div>

                    <button
                      type="button"
                      className="btn-account-danger"
                      onClick={() => {
                        setDeleteModalOpen(true);
                        setDeletePassword("");
                        setDeleteError("");
                      }}
                    >
                      <Trash2 size={15} />
                      <span>Delete Account</span>
                    </button>
                  </section>
                </div>
              )}
            </>
          )}
          </div>
        </main>
      </div>

      {/* Delete Account Confirmation Dialog */}
      {deleteModalOpen && (
        <div className="modal-overlay" onClick={() => !deleteBusy && setDeleteModalOpen(false)}>
          <div className="modal-card" style={{ maxWidth: 460 }} onClick={(e) => e.stopPropagation()}>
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
                className="modal-close-btn"
                onClick={() => setDeleteModalOpen(false)}
                disabled={deleteBusy}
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
                <input
                  id="delete-confirm-pw"
                  type="password"
                  value={deletePassword}
                  onChange={(e) => setDeletePassword(e.target.value)}
                  placeholder="Enter your current password"
                  required
                />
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
