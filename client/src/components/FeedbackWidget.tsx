import React from "react";
import { MessageSquarePlus } from "lucide-react";
import { User } from "../services/api";

interface FeedbackWidgetProps {
  user: User | null;
  currentPath: string;
  onNavigate: (path: string) => void;
  hidden?: boolean;
}

export function FeedbackWidget({
  currentPath,
  onNavigate,
  hidden = false,
}: FeedbackWidgetProps) {
  if (hidden) return null;

  const handleOpenFeedbackPage = () => {
    try {
      if (currentPath && currentPath !== "/report-bug") {
        sessionStorage.setItem("fs_feedback_return_path", currentPath);
      }
    } catch {
      // ignore storage errors
    }
    onNavigate("/report-bug");
  };

  return (
    <button
      type="button"
      className="fs-floating-feedback-btn"
      onClick={handleOpenFeedbackPage}
      title="Report a Bug / Suggestions"
      aria-label="Send Feedback"
    >
      <MessageSquarePlus size={20} />
    </button>
  );
}
