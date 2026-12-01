import React from "react";
import {
  Users,
  Lock,
  Bell,
  UserCheck,
  Settings,
  ShieldCheck,
  ExternalLink,
} from "lucide-react";

export type AccountTab = "profile" | "security" | "notifications" | "account";

interface AccountSidebarProps {
  activeTab: AccountTab;
  onSelectTab: (tab: AccountTab) => void;
}

const NAV_ITEMS: Array<{
  id: AccountTab;
  label: string;
  IconComponent: React.ComponentType<{ size?: number; className?: string }>;
}> = [
  { id: "profile", label: "Profile", IconComponent: Users },
  { id: "security", label: "Security", IconComponent: Lock },
  { id: "notifications", label: "Notifications", IconComponent: Bell },
  { id: "account", label: "Account Management", IconComponent: UserCheck },
];

export function AccountSidebar({ activeTab, onSelectTab }: AccountSidebarProps) {
  const handleLearnSecurity = () => {
    onSelectTab("security");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <aside className="account-sidebar-card" aria-label="Account Settings Navigation">
      {/* Subtle decorative dark wave in the bottom region of the sidebar */}
      <div className="account-sidebar-wave" aria-hidden="true">
        <svg
          className="account-sidebar-wave-svg"
          viewBox="0 0 320 130"
          preserveAspectRatio="none"
          fill="none"
        >
          <defs>
            <linearGradient id="acct-sb-wave-a" x1="0.3" y1="0" x2="0.7" y2="1">
              <stop offset="0%" stopColor="#2B2B30" stopOpacity="0.48" />
              <stop offset="55%" stopColor="#1B1B1F" stopOpacity="0.32" />
              <stop offset="100%" stopColor="#121214" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="acct-sb-wave-b" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#222227" stopOpacity="0.42" />
              <stop offset="100%" stopColor="#121214" stopOpacity="0.04" />
            </linearGradient>
          </defs>
          <path
            className="account-wave-path-back"
            d="M-20,76 C50,42 130,96 205,62 C255,39 295,52 340,42 L340,140 L-20,140 Z"
            fill="url(#acct-sb-wave-a)"
          />
          <path
            className="account-wave-path-front"
            d="M-20,100 C70,74 148,112 232,80 C275,64 308,72 340,66 L340,140 L-20,140 Z"
            fill="url(#acct-sb-wave-b)"
          />
        </svg>
      </div>

      <div className="account-sidebar-inner">
        {/* Sidebar Header */}
        <div className="account-sidebar-head">
          <span className="account-sidebar-head-icon" aria-hidden="true">
            <Settings size={20} />
          </span>
          <div className="account-sidebar-head-text">
            <strong>Account Settings</strong>
            <span>Manage your account preferences</span>
          </div>
        </div>

        {/* Navigation Items */}
        <nav className="account-sidebar-nav-list" aria-label="Settings sections">
          {NAV_ITEMS.map(({ id, label, IconComponent }) => {
            const isActive = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                aria-current={isActive ? "page" : undefined}
                className={`account-nav-item ${isActive ? "active" : ""}`}
                onClick={() => onSelectTab(id)}
              >
                <IconComponent size={16} className="account-nav-icon" />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>

        {/* Bottom Security Callout */}
        <div className="account-security-callout">
          <div className="account-security-illustration" aria-hidden="true">
            <svg width="72" height="58" viewBox="0 0 62 50" fill="none">
              <rect
                x="11"
                y="5"
                width="40"
                height="28"
                rx="6"
                fill="#1D1D20"
                stroke="#35353B"
                strokeWidth="1.2"
              />
              <path
                d="M7 15C7 12.2386 9.23858 10 12 10H23.5L27.5 14H50C52.7614 14 55 16.2386 55 19V39C55 41.7614 52.7614 44 50 44H12C9.23858 44 7 41.7614 7 39V15Z"
                fill="url(#acct-folder-grad)"
                stroke="#43434A"
                strokeWidth="1.2"
              />
              <defs>
                <linearGradient id="acct-folder-grad" x1="31" y1="10" x2="31" y2="44" gradientUnits="userSpaceOnUse">
                  <stop stopColor="#3B3B42" />
                  <stop offset="1" stopColor="#1F1F23" />
                </linearGradient>
              </defs>
            </svg>
          </div>

          <div className="account-security-callout-copy">
            <h3>Keep Your Account Secure</h3>
            <p>
              Update your information, manage access, and control your preferences from one place.
            </p>
          </div>

          <button
            type="button"
            className="btn-account-security-link"
            onClick={handleLearnSecurity}
          >
            <span className="security-link-left">
              <ShieldCheck size={15} />
              <span>Learn about security</span>
            </span>
            <ExternalLink size={14} className="security-link-ext" />
          </button>
        </div>
      </div>
    </aside>
  );
}
