import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Bug,
  Lightbulb,
  MessageSquare,
  Paperclip,
  Image as ImageIcon,
  Send,
  X,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import { api, User } from "../services/api";
import { useToast } from "./Toast/ToastContext";

export type FeedbackCategory = "bug" | "feature" | "general";

interface FeedbackFormProps {
  user?: User | null;
  currentRoute?: string;
  initialCategory?: FeedbackCategory;
  allowGeneral?: boolean;
  onCategoryChange?: (category: FeedbackCategory) => void;
  onSuccess?: (res: { referenceId: string; message: string }) => void;
  onDone?: () => void;
  doneLabel?: string;
}

const MAX_SCREENSHOT_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);
const MAX_DETAILS_LENGTH = 500;
const APP_VERSION = "1.0.0";

function detectSafeTechContext(route: string) {
  if (typeof window === "undefined") {
    return {
      browserInfo: "",
      operatingSystem: "",
      screenDimensions: "",
      currentRoute: route,
      appVersion: APP_VERSION,
    };
  }

  const ua = navigator.userAgent || "";
  let browser = "Browser";
  if (ua.includes("Edg/")) {
    const m = ua.match(/Edg\/([\d.]+)/);
    browser = `Edge ${m?.[1] || ""}`.trim();
  } else if (ua.includes("Chrome/")) {
    const m = ua.match(/Chrome\/([\d.]+)/);
    browser = `Chrome ${m?.[1] || ""}`.trim();
  } else if (ua.includes("Firefox/")) {
    const m = ua.match(/Firefox\/([\d.]+)/);
    browser = `Firefox ${m?.[1] || ""}`.trim();
  } else if (ua.includes("Safari/")) {
    const m = ua.match(/Version\/([\d.]+)/);
    browser = `Safari ${m?.[1] || ""}`.trim();
  }

  let os = "Unknown OS";
  if (ua.includes("Windows")) os = "Windows";
  else if (ua.includes("Mac OS")) os = "macOS";
  else if (ua.includes("Android")) os = "Android";
  else if (ua.includes("iPhone") || ua.includes("iPad")) os = "iOS";
  else if (ua.includes("Linux")) os = "Linux";

  return {
    browserInfo: browser,
    operatingSystem: os,
    screenDimensions: `${window.innerWidth}x${window.innerHeight}`,
    currentRoute: route || "/feedback",
    appVersion: APP_VERSION,
  };
}

export function FeedbackForm({
  user,
  currentRoute = "/feedback",
  initialCategory = "bug",
  allowGeneral = true,
  onCategoryChange,
  onSuccess,
  onDone,
  doneLabel = "Done",
}: FeedbackFormProps) {
  const { showToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const normalizedInitial: FeedbackCategory =
    !allowGeneral && initialCategory === "general" ? "bug" : initialCategory;

  const [category, setCategory] = useState<FeedbackCategory>(normalizedInitial);
  const [primaryText, setPrimaryText] = useState("");
  const [detailsText, setDetailsText] = useState("");
  const [screenshotFile, setScreenshotFile] = useState<File | null>(null);
  const [screenshotPreview, setScreenshotPreview] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const [primaryError, setPrimaryError] = useState("");
  const [screenshotError, setScreenshotError] = useState("");
  const [submitError, setSubmitError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);

  useEffect(() => {
    const next = !allowGeneral && initialCategory === "general" ? "bug" : initialCategory;
    setCategory(next);
  }, [initialCategory, allowGeneral]);

  useEffect(() => {
    return () => {
      if (screenshotPreview) URL.revokeObjectURL(screenshotPreview);
    };
  }, [screenshotPreview]);

  const techContext = useMemo(
    () => detectSafeTechContext(currentRoute),
    [currentRoute]
  );

  const selectCategory = (next: FeedbackCategory) => {
    setCategory(next);
    setPrimaryError("");
    setSubmitError("");
    onCategoryChange?.(next);
  };

  const applyScreenshotFile = (file: File) => {
    const mime = (file.type || "").toLowerCase();
    if (!ALLOWED_MIME_TYPES.has(mime)) {
      setScreenshotError("Only PNG, JPG, or WebP images are allowed.");
      return;
    }
    if (file.size > MAX_SCREENSHOT_BYTES) {
      setScreenshotError("Screenshot must be 5 MB or smaller.");
      return;
    }
    setScreenshotError("");
    if (screenshotPreview) URL.revokeObjectURL(screenshotPreview);
    setScreenshotFile(file);
    setScreenshotPreview(URL.createObjectURL(file));
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    applyScreenshotFile(file);
  };

  const handleRemoveScreenshot = (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    if (screenshotPreview) URL.revokeObjectURL(screenshotPreview);
    setScreenshotFile(null);
    setScreenshotPreview(null);
    setScreenshotError("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) applyScreenshotFile(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const trimmedPrimary = primaryText.trim();
    const trimmedDetails = detailsText.trim();

    setSubmitError("");
    if (trimmedPrimary.length < 3) {
      setPrimaryError(
        category === "feature"
          ? "Please enter your feature idea (at least 3 characters)."
          : "Please enter a short description (at least 3 characters)."
      );
      return;
    }

    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append("category", category);
      formData.append("title", trimmedPrimary);
      formData.append("description", trimmedDetails || trimmedPrimary);

      if (user?.email) {
        formData.append("email", user.email);
      }

      if (category === "bug") {
        formData.append("severity", "Medium");
      }

      formData.append("browserInfo", techContext.browserInfo);
      formData.append("operatingSystem", techContext.operatingSystem);
      formData.append("screenDimensions", techContext.screenDimensions);
      formData.append("currentRoute", techContext.currentRoute);
      formData.append("appVersion", techContext.appVersion);

      if (screenshotFile) {
        formData.append("screenshot", screenshotFile);
      }

      const res = await api.submitFeedback(formData);
      setSubmittedRef(res.referenceId);
      showToast({
        type: "success",
        title: "Thank you for helping improve FileShare!",
        message: `Reference ID: ${res.referenceId}`,
        duration: 5000,
      });
      onSuccess?.(res);
    } catch (err: any) {
      const msg = err?.message || "Failed to submit feedback. Please try again.";
      setSubmitError(msg);
      showToast({
        type: "error",
        title: "Submission failed",
        message: msg,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleReset = () => {
    setSubmittedRef(null);
    setPrimaryText("");
    setDetailsText("");
    setPrimaryError("");
    setSubmitError("");
    handleRemoveScreenshot();
  };

  if (submittedRef) {
    const typeLabel =
      category === "bug"
        ? "bug report"
        : category === "feature"
        ? "suggestion"
        : "feedback";

    return (
      <div className="fs-feedback-success-card" role="status">
        <div className="fs-feedback-success-icon">
          <CheckCircle2 size={32} />
        </div>
        <h3>Thank you for helping improve FileShare!</h3>
        <p>Your {typeLabel} has been saved and forwarded for review.</p>
        <div className="fs-feedback-ref-pill">
          <span>Reference ID</span>
          <strong>{submittedRef}</strong>
        </div>
        <div className="fs-feedback-success-actions">
          <button
            type="button"
            className="fs-fb-btn-secondary"
            onClick={handleReset}
          >
            Submit Another
          </button>
          {onDone && (
            <button
              type="button"
              className="fs-fb-btn-primary"
              onClick={onDone}
            >
              {doneLabel}
            </button>
          )}
        </div>
      </div>
    );
  }

  const firstFieldLabel =
    category === "feature" ? "Feature Ideas *" : "Short Description *";

  const firstFieldPlaceholder =
    category === "bug"
      ? "e.g. File preview is not working for PDFs."
      : category === "feature"
      ? "e.g. Add keyboard shortcuts or custom tags for study files."
      : "e.g. Share your thoughts or feedback about FileShare.";

  return (
    <form className="fs-fb-page-form" onSubmit={handleSubmit} noValidate>
      {/* Segmented Pill Toggle */}
      <div className="fs-fb-segmented-wrap">
        <div
          className={`fs-fb-segmented ${allowGeneral ? "is-three" : ""}`}
          role="tablist"
          aria-label="Feedback category"
        >
          <button
            type="button"
            role="tab"
            aria-selected={category === "bug"}
            className={`fs-fb-seg-btn ${category === "bug" ? "active" : ""}`}
            onClick={() => selectCategory("bug")}
          >
            <Bug size={16} />
            <span>Report a Bug</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={category === "feature"}
            className={`fs-fb-seg-btn ${category === "feature" ? "active" : ""}`}
            onClick={() => selectCategory("feature")}
          >
            <Lightbulb size={16} />
            <span>Suggestions</span>
          </button>

          {allowGeneral && (
            <button
              type="button"
              role="tab"
              aria-selected={category === "general"}
              className={`fs-fb-seg-btn ${category === "general" ? "active" : ""}`}
              onClick={() => selectCategory("general")}
            >
              <MessageSquare size={16} />
              <span>General Feedback</span>
            </button>
          )}
        </div>
      </div>

      {/* First Field */}
      <div className="fs-fb-page-field">
        <label htmlFor="fs-fb-primary" className="fs-fb-page-label">
          {firstFieldLabel}
        </label>
        <input
          id="fs-fb-primary"
          type="text"
          className={`fs-fb-page-input ${primaryError ? "has-error" : ""}`}
          value={primaryText}
          onChange={(e) => {
            setPrimaryText(e.target.value);
            if (primaryError) setPrimaryError("");
            if (submitError) setSubmitError("");
          }}
          placeholder={firstFieldPlaceholder}
          maxLength={160}
          required
        />
        {primaryError && <span className="fs-fb-error">{primaryError}</span>}
      </div>

      {/* Second Field: Additional Details (Optional) */}
      <div className="fs-fb-page-field">
        <label htmlFor="fs-fb-details" className="fs-fb-page-label">
          Additional Details (Optional)
        </label>
        <textarea
          id="fs-fb-details"
          className="fs-fb-page-textarea"
          rows={4}
          maxLength={MAX_DETAILS_LENGTH}
          value={detailsText}
          onChange={(e) => setDetailsText(e.target.value.slice(0, MAX_DETAILS_LENGTH))}
          placeholder="Tell us more about the issue or your suggestion..."
        />
        <div className="fs-fb-char-count">
          {detailsText.length} / {MAX_DETAILS_LENGTH}
        </div>
      </div>

      {/* Screenshot Dropzone */}
      <div className="fs-fb-page-field">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={handleFileInputChange}
          style={{ display: "none" }}
          aria-label="Attach a screenshot"
        />

        {!screenshotFile ? (
          <div
            role="button"
            tabIndex={0}
            className={`fs-fb-dropzone ${isDragging ? "is-dragging" : ""}`}
            onClick={() => fileInputRef.current?.click()}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
          >
            <div className="fs-fb-dropzone-center">
              <Paperclip size={18} className="fs-fb-dropzone-clip" />
              <div className="fs-fb-dropzone-text">
                <div>
                  <strong>Attach a Screenshot</strong> <span>(Optional)</span>
                </div>
                <small>Drag &amp; drop or click to upload</small>
              </div>
            </div>
            <span className="fs-fb-dropzone-thumb-icon" aria-hidden="true">
              <ImageIcon size={17} />
            </span>
          </div>
        ) : (
          <div className="fs-fb-page-preview">
            {screenshotPreview && (
              <img
                src={screenshotPreview}
                alt="Attached screenshot preview"
                className="fs-fb-page-preview-img"
              />
            )}
            <div className="fs-fb-page-preview-meta">
              <strong>{screenshotFile.name}</strong>
              <span>{(screenshotFile.size / 1024).toFixed(0)} KB</span>
            </div>
            <button
              type="button"
              className="fs-fb-page-preview-remove"
              onClick={handleRemoveScreenshot}
              aria-label="Remove screenshot"
            >
              <X size={15} />
            </button>
          </div>
        )}
        {screenshotError && <span className="fs-fb-error">{screenshotError}</span>}
      </div>

      {submitError && (
        <div className="fs-fb-submit-error" role="alert">
          <AlertCircle size={16} />
          <span>{submitError}</span>
        </div>
      )}

      <button type="submit" className="fs-fb-submit-pill" disabled={submitting}>
        <Send size={16} />
        <span>{submitting ? "Submitting..." : "Submit Feedback"}</span>
      </button>
    </form>
  );
}
