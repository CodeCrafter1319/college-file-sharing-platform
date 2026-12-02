import React from "react";
import { Info, LogOut, Trash2 } from "lucide-react";
import { User } from "../../services/api";

interface AccountManagementSectionProps {
  accountUser: User | null;
  formattedCreatedDate: string;
  onLogout: () => void;
  onOpenDeleteModal: () => void;
}

export function AccountManagementSection({
  accountUser,
  formattedCreatedDate,
  onLogout,
  onOpenDeleteModal,
}: AccountManagementSectionProps) {
  return (
    <div className="account-section-stack">
      {/* 1. Account Information Card */}
      <section className="account-card account-card-grid-shell">
        <div className="account-card-icon-col" aria-hidden="true">
          <div className="account-card-icon-badge">
            <Info size={19} />
          </div>
        </div>

        <div className="account-card-main-col">
          <div className="account-card-head-copy">
            <h2>Account Information</h2>
            <p>Summary of your FileShare registration and status.</p>
          </div>

          <div className="account-info-grid">
            <div className="account-info-item">
              <span>Registered Email</span>
              <strong>{accountUser?.email || "—"}</strong>
            </div>
            <div className="account-info-item">
              <span>Account Created</span>
              <strong>{formattedCreatedDate}</strong>
            </div>
            <div className="account-info-item">
              <span>Account Status</span>
              <strong className={accountUser?.isVerified ? "status-active-text" : "status-muted-text"}>
                {accountUser?.isActive !== false ? "Active" : "Deactivated"} •{" "}
                {accountUser?.isVerified ? "Verified" : "Unverified"}
              </strong>
            </div>
          </div>

          <div className="account-form-actions" style={{ marginTop: 18 }}>
            <button type="button" className="btn-account-secondary" onClick={onLogout}>
              <LogOut size={15} />
              <span>Log out</span>
            </button>
          </div>
        </div>
      </section>

      {/* 2. Danger Zone: Delete Account */}
      <section className="account-card danger-zone account-card-grid-shell">
        <div className="account-card-icon-col" aria-hidden="true">
          <div className="account-card-icon-badge danger">
            <Trash2 size={19} />
          </div>
        </div>

        <div className="account-card-main-col">
          <div className="account-card-head-copy" style={{ marginBottom: 16 }}>
            <h2>Delete Account</h2>
            <p>
              Permanently remove your FileShare account. Shared files in collaborative groups are
              preserved, and ownership of multi-member groups you created is transferred to another
              member.
            </p>
          </div>

          <div className="account-danger-action-row">
            <button
              type="button"
              className="btn-account-danger"
              onClick={onOpenDeleteModal}
            >
              <Trash2 size={15} />
              <span>Delete Account</span>
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
