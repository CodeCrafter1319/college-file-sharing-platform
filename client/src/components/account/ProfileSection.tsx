import React from "react";
import {
  User as UserIcon,
  Users,
  Mail,
  Calendar,
  Pencil,
  Check,
  CheckCircle2,
  Trash2,
} from "lucide-react";
import { User } from "../../services/api";
import { Avatar } from "../Icons";

interface ProfileSectionProps {
  accountUser: User | null;
  displayedAvatar: string;
  formattedCreatedDate: string;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  pendingAvatarFile: File | null;
  avatarBusy: boolean;
  onAvatarFileSelect: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onSaveAvatar: () => void;
  onCancelAvatar: () => void;
  onRemoveAvatar: () => void;
  fullName: string;
  onFullNameChange: (val: string) => void;
  savingName: boolean;
  onSaveName: (e: React.FormEvent) => void;
  onResetName: () => void;
  changeEmailOpen: boolean;
  onToggleChangeEmail: () => void;
  emailStep: "input" | "otp";
  onEmailStepBack: () => void;
  newEmail: string;
  onNewEmailChange: (val: string) => void;
  emailOtp: string;
  onEmailOtpChange: (val: string) => void;
  emailBusy: boolean;
  onRequestEmailOtp: (e: React.FormEvent) => void;
  onVerifyEmailOtp: (e: React.FormEvent) => void;
}

export function ProfileSection({
  accountUser,
  displayedAvatar,
  formattedCreatedDate,
  fileInputRef,
  pendingAvatarFile,
  avatarBusy,
  onAvatarFileSelect,
  onSaveAvatar,
  onCancelAvatar,
  onRemoveAvatar,
  fullName,
  onFullNameChange,
  savingName,
  onSaveName,
  onResetName,
  changeEmailOpen,
  onToggleChangeEmail,
  emailStep,
  onEmailStepBack,
  newEmail,
  onNewEmailChange,
  emailOtp,
  onEmailOtpChange,
  emailBusy,
  onRequestEmailOtp,
  onVerifyEmailOtp,
}: ProfileSectionProps) {
  const isNameUnchanged = fullName.trim() === (accountUser?.name || "").trim();

  return (
    <div className="account-section-stack">
      {/* 1. Profile Overview Card */}
      <section className="account-card account-profile-overview-card">
        <div className="account-profile-overview-row">
          <div className="account-profile-avatar-wrap">
            <Avatar
              name={accountUser?.name}
              avatarUrl={displayedAvatar}
              size={84}
            />
            <button
              type="button"
              className="account-avatar-edit-btn"
              onClick={() => fileInputRef.current?.click()}
              disabled={avatarBusy}
              title={accountUser?.avatar ? "Change profile picture" : "Upload profile picture"}
              aria-label={accountUser?.avatar ? "Change profile picture" : "Upload profile picture"}
            >
              <Pencil size={12} />
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              style={{ display: "none" }}
              onChange={onAvatarFileSelect}
            />
          </div>

          <div className="account-profile-overview-meta">
            <h2>{accountUser?.name || "FileShare User"}</h2>
            <p className="account-profile-overview-email">{accountUser?.email || "—"}</p>
            <div className="account-profile-overview-badges">
              {accountUser?.isVerified ? (
                <span className="verified-green-badge">
                  <Check size={12} />
                  <span>Verified</span>
                </span>
              ) : (
                <span className="unverified-muted-badge">Unverified</span>
              )}

              {accountUser?.avatar && !pendingAvatarFile && (
                <button
                  type="button"
                  className="btn-account-inline-remove"
                  onClick={onRemoveAvatar}
                  disabled={avatarBusy}
                >
                  <Trash2 size={12} />
                  <span>Remove photo</span>
                </button>
              )}
            </div>

            {pendingAvatarFile && (
              <div className="account-pending-avatar-bar">
                <small className="account-hint-text">
                  Previewing "{pendingAvatarFile.name}"
                </small>
                <div className="account-btn-row">
                  <button
                    type="button"
                    className="btn-account-primary btn-compact"
                    onClick={onSaveAvatar}
                    disabled={avatarBusy}
                  >
                    {avatarBusy ? "Saving..." : "Save Picture"}
                  </button>
                  <button
                    type="button"
                    className="btn-account-secondary btn-compact"
                    onClick={onCancelAvatar}
                    disabled={avatarBusy}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 2. Personal Information Card */}
      <section className="account-card account-card-grid-shell">
        <div className="account-card-icon-col" aria-hidden="true">
          <div className="account-card-icon-badge">
            <Users size={19} />
          </div>
        </div>

        <div className="account-card-main-col">
          <div className="account-card-head-copy">
            <h2>Personal Information</h2>
            <p>Update your display name or email address.</p>
          </div>

          <form onSubmit={onSaveName} className="account-form">
            <div className="account-field-group">
              <label htmlFor="account-fullname">Full Name</label>
              <div className="account-input-with-icon">
                <UserIcon size={15} className="account-input-leading-icon" />
                <input
                  id="account-fullname"
                  type="text"
                  value={fullName}
                  onChange={(e) => onFullNameChange(e.target.value)}
                  placeholder="Enter your full name"
                  maxLength={60}
                  required
                />
              </div>
            </div>

            <div className="account-field-group">
              <label>Email Address</label>
              <div className="account-email-readonly-row">
                <div className="account-email-display">
                  <Mail size={15} className="account-email-icon" />
                  <span className="account-email-text">{accountUser?.email || "—"}</span>
                  {accountUser?.isVerified && (
                    <span className="verified-green-badge">
                      <Check size={12} />
                      <span>Verified</span>
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  className="btn-account-secondary"
                  onClick={onToggleChangeEmail}
                >
                  <Pencil size={14} />
                  <span>{changeEmailOpen ? "Cancel" : "Change Email"}</span>
                </button>
              </div>
            </div>

            <div className="account-field-group">
              <label>Account Created Date</label>
              <div className="account-readonly-box compact-fit">
                <Calendar size={15} className="account-email-icon" />
                <span>{formattedCreatedDate}</span>
              </div>
            </div>

            <div className="account-form-actions align-right profile-actions-row">
              <button
                type="button"
                className="btn-account-secondary"
                onClick={onResetName}
                disabled={savingName || isNameUnchanged}
              >
                Reset
              </button>
              <button
                type="submit"
                className="btn-account-white"
                disabled={savingName || isNameUnchanged}
              >
                <Check size={15} />
                <span>{savingName ? "Saving..." : "Save Changes"}</span>
              </button>
            </div>
          </form>

          {/* Change Email OTP Flow */}
          {changeEmailOpen && (
            <div className="account-subpanel">
              <h3>Change Verified Email</h3>
              <p>
                We will send a 6-digit verification code to your new email address. Your existing
                email stays active until verification succeeds.
              </p>

              {emailStep === "input" ? (
                <form onSubmit={onRequestEmailOtp} className="account-inline-form">
                  <input
                    type="email"
                    value={newEmail}
                    onChange={(e) => onNewEmailChange(e.target.value)}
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
                <form onSubmit={onVerifyEmailOtp} className="account-inline-form">
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={emailOtp}
                    onChange={(e) => onEmailOtpChange(e.target.value.replace(/\D/g, ""))}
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
                    onClick={onEmailStepBack}
                    disabled={emailBusy}
                  >
                    Back
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
