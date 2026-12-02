import React from "react";
import { Bell, Folder, Megaphone, UserPlus, Mail } from "lucide-react";
import { NotificationPreferences } from "../../services/api";

interface NotificationsSectionProps {
  prefs: NotificationPreferences;
  prefsBusyKey: string | null;
  onTogglePref: (key: keyof NotificationPreferences) => void;
}

const PREFERENCE_ITEMS: Array<{
  key: keyof NotificationPreferences;
  title: string;
  description: string;
  IconComponent: React.ComponentType<{ size?: number; className?: string }>;
}> = [
  {
    key: "newFileUploaded",
    title: "New file uploaded in my groups",
    description: "Show activity updates when members share new files in your groups.",
    IconComponent: Folder,
  },
  {
    key: "groupAnnouncements",
    title: "New group announcements",
    description: "Preference saved for group-wide announcement alerts when enabled.",
    IconComponent: Megaphone,
  },
  {
    key: "addedToGroup",
    title: "Added to a new group",
    description: "Notify you when you join or are added to a study group.",
    IconComponent: UserPlus,
  },
  {
    key: "emailNotifications",
    title: "Email notifications",
    description: "Preference saved for email digests of important group activity.",
    IconComponent: Mail,
  },
];

export function NotificationsSection({
  prefs,
  prefsBusyKey,
  onTogglePref,
}: NotificationsSectionProps) {
  return (
    <div className="account-section-stack">
      <section className="account-card account-notifications-card">
        <div className="account-card-grid-shell no-padding-shell">
          <div className="account-card-icon-col" aria-hidden="true">
            <div className="account-card-icon-badge">
              <Bell size={19} />
            </div>
          </div>
          <div className="account-card-main-col">
            <div className="account-card-head-copy" style={{ marginBottom: 10 }}>
              <h2>Notification Preferences</h2>
              <p>
                Choose which group updates you want to receive. Changes are saved automatically.
              </p>
            </div>
          </div>
        </div>

        <div className="account-toggle-list">
          {PREFERENCE_ITEMS.map(({ key, title, description, IconComponent }) => {
            const isEnabled = Boolean(prefs[key]);
            const isBusy = prefsBusyKey === key;
            return (
              <div key={key} className="account-toggle-row">
                <div className="account-toggle-row-icon-col" aria-hidden="true">
                  <IconComponent size={20} className="account-toggle-row-icon" />
                </div>
                <div className="account-toggle-row-text">
                  <strong>{title}</strong>
                  <p>{description}</p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={isEnabled}
                  aria-label={title}
                  className={`account-switch ${isEnabled ? "on" : ""}`}
                  onClick={() => onTogglePref(key)}
                  disabled={isBusy}
                >
                  <span className="account-switch-thumb" />
                </button>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
