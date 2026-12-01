import React, { useState } from "react";
import { Lock, Eye, EyeOff, CheckCircle2, Monitor, LogOut, Shield } from "lucide-react";
import { User } from "../../services/api";
import { GoogleAuthButton } from "../GoogleAuthButton";

interface SecuritySectionProps {
  accountUser: User | null;
  currentPassword: string;
  onCurrentPasswordChange: (val: string) => void;
  newPassword: string;
  onNewPasswordChange: (val: string) => void;
  confirmPassword: string;
  onConfirmPasswordChange: (val: string) => void;
  passwordBusy: boolean;
  onChangePassword: (e: React.FormEvent) => void;
  googleLinkBusy: boolean;
  onGoogleCredential: (idToken: string) => void;
  onGoogleError: (msg: string) => void;
  sessionBusy: boolean;
  onLogout: () => void;
  onLogoutAll: () => void;
}

function GoogleLogoBadgeIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}

export function SecuritySection({
  accountUser,
  currentPassword,
  onCurrentPasswordChange,
  newPassword,
  onNewPasswordChange,
  confirmPassword,
  onConfirmPasswordChange,
  passwordBusy,
  onChangePassword,
  googleLinkBusy,
  onGoogleCredential,
  onGoogleError,
  sessionBusy,
  onLogout,
  onLogoutAll,
}: SecuritySectionProps) {
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [showConfirmPw, setShowConfirmPw] = useState(false);

  return (
    <div className="account-section-stack">
      {/* 1. Change Password Card */}
      <section className="account-card account-card-grid-shell">
        <div className="account-card-icon-col" aria-hidden="true">
          <div className="account-card-icon-badge">
            <Lock size={19} />
          </div>
        </div>

        <div className="account-card-main-col">
          <div className="account-card-head-copy">
            <h2>Change Password</h2>
            <p>
              Use a strong password with at least 8 characters, uppercase, lowercase, and a number.
            </p>
          </div>

          <form onSubmit={onChangePassword} className="account-form">
            <div className="account-field-group">
              <label htmlFor="current-pw">Current Password</label>
              <div className="account-input-with-icon has-trailing">
                <Lock size={15} className="account-input-leading-icon" />
                <input
                  id="current-pw"
                  type={showCurrentPw ? "text" : "password"}
                  value={currentPassword}
                  onChange={(e) => onCurrentPasswordChange(e.target.value)}
                  placeholder="Enter current password"
                  autoComplete="current-password"
                  required
                />
                <button
                  type="button"
                  className="account-password-toggle-btn"
                  onClick={() => setShowCurrentPw((v) => !v)}
                  aria-label={showCurrentPw ? "Hide current password" : "Show current password"}
                >
                  {showCurrentPw ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </div>

            <div className="account-field-group">
              <label htmlFor="new-pw">New Password</label>
              <div className="account-input-with-icon has-trailing">
                <Lock size={15} className="account-input-leading-icon" />
                <input
                  id="new-pw"
                  type={showNewPw ? "text" : "password"}
                  value={newPassword}
                  onChange={(e) => onNewPasswordChange(e.target.value)}
                  placeholder="At least 8 characters"
                  autoComplete="new-password"
                  required
                />
                <button
                  type="button"
                  className="account-password-toggle-btn"
                  onClick={() => setShowNewPw((v) => !v)}
                  aria-label={showNewPw ? "Hide new password" : "Show new password"}
                >
                  {showNewPw ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </div>

            <div className="account-field-group">
              <label htmlFor="confirm-pw">Confirm New Password</label>
              <div className="account-input-with-icon has-trailing">
                <Lock size={15} className="account-input-leading-icon" />
                <input
                  id="confirm-pw"
                  type={showConfirmPw ? "text" : "password"}
                  value={confirmPassword}
                  onChange={(e) => onConfirmPasswordChange(e.target.value)}
                  placeholder="Re-enter new password"
                  autoComplete="new-password"
                  required
                />
                <button
                  type="button"
                  className="account-password-toggle-btn"
                  onClick={() => setShowConfirmPw((v) => !v)}
                  aria-label={showConfirmPw ? "Hide confirm password" : "Show confirm password"}
                >
                  {showConfirmPw ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </div>

            <div className="account-form-actions">
              <button
                type="submit"
                className="btn-account-primary btn-orange-white-text"
                disabled={passwordBusy}
              >
                <Lock size={15} />
                <span>{passwordBusy ? "Updating..." : "Change Password"}</span>
              </button>
            </div>
          </form>
        </div>
      </section>

      {/* 2. Google Account Card */}
      <section className="account-card account-card-grid-shell">
        <div className="account-card-icon-col" aria-hidden="true">
          <div className="account-card-icon-badge google-badge-plain">
            <GoogleLogoBadgeIcon />
          </div>
        </div>

        <div className="account-card-main-col">
          <div className="account-card-head-split">
            <div className="account-card-head-copy" style={{ marginBottom: 0 }}>
              <h2>Google Account</h2>
              <p>
                Link your Google account ({accountUser?.email || "—"}) to sign in with Google and
                sync your Google name and profile picture.
              </p>
            </div>

            {accountUser?.googleLinked ? (
              <span className="verified-green-badge account-status-pill-right">
                <CheckCircle2 size={12} />
                <span>Linked</span>
              </span>
            ) : (
              <span className="account-muted-status-right">Not Linked</span>
            )}
          </div>

          <div className="account-google-action-area">
            {accountUser?.googleLinked && (
              <div className="account-google-linked-note">
                <CheckCircle2 size={15} className="google-linked-check" />
                <span>
                  Connected with Google ({accountUser.email}). You can re-sync your Google name
                  and profile picture below.
                </span>
              </div>
            )}

            <div className="account-google-button-box">
              <GoogleAuthButton
                mode="link"
                loading={googleLinkBusy}
                onCredential={onGoogleCredential}
                onError={onGoogleError}
              />
            </div>
          </div>
        </div>
      </section>

      {/* 3. Session Management Card */}
      <section className="account-card account-card-grid-shell">
        <div className="account-card-icon-col" aria-hidden="true">
          <div className="account-card-icon-badge">
            <Monitor size={19} />
          </div>
        </div>

        <div className="account-card-main-col">
          <div className="account-card-head-copy">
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
              onClick={onLogoutAll}
              disabled={sessionBusy}
            >
              <Shield size={15} />
              <span>{sessionBusy ? "Signing out..." : "Logout From All Devices"}</span>
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
