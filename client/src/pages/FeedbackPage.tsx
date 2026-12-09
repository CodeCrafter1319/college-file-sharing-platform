import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Bell,
  HelpCircle,
  LifeBuoy,
  Bug,
  Lightbulb,
} from "lucide-react";
import { User } from "../services/api";
import { Icon, Avatar } from "../components/Icons";
import { NotificationsModal } from "../components/Modals";
import WaveBackground from "../components/WaveBackground";
import { FeedbackForm, FeedbackCategory } from "../components/FeedbackForm";

interface FeedbackPageProps {
  user: User | null;
  isAuthenticated: boolean;
  onNavigate: (path: string) => void;
}

function getInitialCategory(): FeedbackCategory {
  if (typeof window === "undefined") return "bug";
  const params = new URLSearchParams(window.location.search);
  const raw = (params.get("category") || params.get("tab") || "").toLowerCase();
  return raw === "feature" || raw === "suggestions" ? "feature" : "bug";
}

function getStoredReturnRoute(): string {
  try {
    const stored = sessionStorage.getItem("fs_feedback_return_path");
    if (stored && stored !== "/report-bug") return stored;
  } catch {
    // ignore storage errors
  }
  return "";
}

export function FeedbackPage({
  user,
  isAuthenticated,
  onNavigate,
}: FeedbackPageProps) {
  const helpMenuRef = useRef<HTMLDivElement>(null);

  const [category, setCategory] = useState<FeedbackCategory>(getInitialCategory);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

  const returnOrigin = useMemo(() => getStoredReturnRoute(), []);

  useEffect(() => {
    if (!helpOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (helpMenuRef.current && !helpMenuRef.current.contains(e.target as Node)) {
        setHelpOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [helpOpen]);

  const handleBack = () => {
    if (isAuthenticated) {
      if (returnOrigin && returnOrigin.startsWith("/app")) {
        onNavigate(returnOrigin);
      } else {
        onNavigate("/app");
      }
      return;
    }
    if (returnOrigin && returnOrigin !== "/report-bug") {
      onNavigate(returnOrigin);
    } else {
      onNavigate("/");
    }
  };

  return (
    <div className="fs-feedback-page-root">
      <WaveBackground />

      {/* Top Header Bar */}
      <header className="fs-fb-page-header">
        <div className="fs-fb-header-left">
          <a
            href={isAuthenticated ? "/app" : "/"}
            className="fs-fb-brand-link"
            onClick={(e) => {
              e.preventDefault();
              onNavigate(isAuthenticated ? "/app" : "/");
            }}
          >
            <Icon name="folder" size={20} className="fs-fb-brand-folder" />
            <span className="fs-fb-brand-name">FileShare</span>
          </a>

          <button type="button" className="fs-fb-back-btn" onClick={handleBack}>
            <ArrowLeft size={16} />
            <span className="fs-fb-back-full">
              {isAuthenticated ? "Back to Dashboard" : "Back to Home"}
            </span>
            <span className="fs-fb-back-short">Back</span>
          </button>
        </div>

        <div className="fs-fb-header-right">
          <button
            type="button"
            className="account-header-icon-btn"
            aria-label="Support Page"
            title="Support Page"
            onClick={() => onNavigate("/feedback")}
          >
            <LifeBuoy size={17} />
          </button>

          {isAuthenticated ? (
            <>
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
                  aria-label="Feedback Help"
                  aria-expanded={helpOpen}
                  title="Feedback Help"
                  onClick={() => setHelpOpen((v) => !v)}
                >
                  <HelpCircle size={17} />
                </button>

                {helpOpen && (
                  <div className="account-help-popover" role="dialog" aria-label="Feedback Help">
                    <strong>Reporting Guidelines</strong>
                    <ul>
                      <li>Choose Report a Bug or Suggestions below to tailor the form.</li>
                      <li>Screenshots accept PNG, JPG, or WebP files up to 5 MB.</li>
                      <li>Every submission generates a unique reference ID for tracking.</li>
                    </ul>
                  </div>
                )}
              </div>

              <button
                type="button"
                className="account-avatar-btn"
                aria-label="Account Settings"
                title="Account Settings"
                onClick={() => onNavigate("/account")}
              >
                <Avatar name={user?.name} avatarUrl={user?.avatar} size={32} />
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="fs-fb-header-signin"
                onClick={() => onNavigate("/login")}
              >
                Sign In
              </button>
              <button
                type="button"
                className="fs-fb-header-cta"
                onClick={() => onNavigate("/register")}
              >
                Get Started
              </button>
            </>
          )}
        </div>
      </header>

      {/* Main Content */}
      <main className="fs-fb-page-main">
        <div className="fs-fb-page-container">
          {/* Title Hero Row */}
          <div className="fs-fb-hero-row">
            <div className="fs-fb-hero-icon" aria-hidden="true">
              {category === "feature" ? <Lightbulb size={26} /> : <Bug size={26} />}
            </div>
            <div className="fs-fb-hero-copy">
              <h1>Report a Bug / Suggestions</h1>
              <p>Help us improve FileShare! Share your feedback with us.</p>
            </div>
          </div>

          {/* Main Form Card */}
          <section className="fs-fb-card" aria-label="Feedback form">
            <FeedbackForm
              user={user}
              currentRoute={returnOrigin || "/report-bug"}
              initialCategory={category}
              allowGeneral={false}
              onCategoryChange={setCategory}
              onDone={handleBack}
              doneLabel={isAuthenticated ? "Back to Dashboard" : "Back to Home"}
            />
          </section>
        </div>
      </main>

      {isAuthenticated && (
        <NotificationsModal
          isOpen={notificationsOpen}
          onClose={() => setNotificationsOpen(false)}
        />
      )}
    </div>
  );
}
