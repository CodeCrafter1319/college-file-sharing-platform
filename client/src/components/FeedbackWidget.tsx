import React, { useEffect, useState } from "react";
import { MessageSquarePlus, X, ExternalLink } from "lucide-react";
import { User } from "../services/api";
import { FeedbackForm } from "./FeedbackForm";

interface FeedbackWidgetProps {
  user: User | null;
  currentPath: string;
  onNavigate: (path: string) => void;
  hidden?: boolean;
}

export function FeedbackWidget({
  user,
  currentPath,
  onNavigate,
  hidden = false,
}: FeedbackWidgetProps) {
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen]);

  if (hidden) return null;

  return (
    <>
      <button
        type="button"
        className="fs-floating-feedback-btn"
        onClick={() => setIsOpen(true)}
        title="Feedback"
        aria-label="Send Feedback"
      >
        <MessageSquarePlus size={20} />
      </button>

      {isOpen && (
        <div
          className="fs-feedback-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="fs-feedback-modal-title"
          onClick={() => setIsOpen(false)}
        >
          <div
            className="fs-feedback-modal-card"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="fs-feedback-modal-header">
              <div>
                <h2 id="fs-feedback-modal-title">Help us make FileShare better</h2>
                <p>Report a bug, suggest a feature, or share general feedback.</p>
              </div>
              <div className="fs-feedback-modal-header-actions">
                <button
                  type="button"
                  className="fs-fb-public-link-btn"
                  onClick={() => {
                    setIsOpen(false);
                    onNavigate("/feedback");
                  }}
                  title="Open full Feedback & Support page"
                >
                  <span>Support Page</span>
                  <ExternalLink size={13} />
                </button>
                <button
                  type="button"
                  className="fs-fb-close-btn"
                  onClick={() => setIsOpen(false)}
                  aria-label="Close feedback modal"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            <div className="fs-feedback-modal-body">
              <FeedbackForm
                user={user}
                currentRoute={currentPath}
                compact
                onCancel={() => setIsOpen(false)}
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
}
