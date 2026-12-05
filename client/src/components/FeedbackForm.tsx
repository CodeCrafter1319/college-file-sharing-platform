import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Bug,
  Lightbulb,
  MessageSquare,
  Upload,
  X,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import { api, User } from "../services/api";
import { useToast } from "./Toast/ToastContext";

export type FeedbackCategory = "bug" | "feature" | "general";
export type BugSeverity = "Low" | "Medium" | "High" | "Critical";

interface FeedbackFormProps {
  user?: User | null;
  currentRoute?: string;
  initialCategory?: FeedbackCategory;
  onSuccess?: (res: { referenceId: string; message: string }) => void;
  onCancel?: () => void;
  compact?: boolean;
}

const MAX_SCREENSHOT_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);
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
    currentRoute: route || window.location.pathname,
    appVersion: APP_VERSION,
  };
}

export function FeedbackForm({
  user,
  currentRoute = "/",
  initialCategory = "bug",
  onSuccess,
  onCancel,
  compact = false,
}: FeedbackFormProps) {
  const { showToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [category, setCategory] = useState<FeedbackCategory>(initialCategory);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [email, setEmail] = useState(() => user?.email || "");
  const [severity, setSeverity] = useState<BugSeverity>("Medium");
  const [tryingToDo, setTryingToDo] = useState("");
  const [reproductionSteps, setReproductionSteps] = useState("");
  const [expectedBehaviour, setExpectedBehaviour] = useState("");
  const [actualBehaviour, setActualBehaviour] = useState("");
  const [featureProblem, setFeatureProblem] = useState("");
  const [featureUseCase, setFeatureUseCase] = useState("");

  const [screenshotFile, setScreenshotFile] = useState<File | null>(null);
  const [screenshotPreview, setScreenshotPreview] = useState<string | null>(null);

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);

  useEffect(() => {
    setCategory(initialCategory);
  }, [initialCategory]);

  useEffect(() => {
    if (user?.email && !email) {
      setEmail(user.email);
    }
  }, [user?.email, email]);

  useEffect(() => {
    return () => {
      if (screenshotPreview) {
        URL.revokeObjectURL(screenshotPreview);
      }
    };
  }, [screenshotPreview]);

  const techContext = useMemo(
    () => detectSafeTechContext(currentRoute),
    [currentRoute]
  );

  const clearFieldError = (key: string) => {
    setErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
    if (submitError) setSubmitError("");
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!ALLOWED_MIME_TYPES.has((file.type || "").toLowerCase())) {
      setErrors((prev) => ({
        ...prev,
        screenshot: "Only PNG, JPG, or WebP images are allowed.",
      }));
      e.target.value = "";
      return;
    }

    if (file.size > MAX_SCREENSHOT_BYTES) {
      setErrors((prev) => ({
        ...prev,
        screenshot: "Screenshot must be 5 MB or smaller.",
      }));
      e.target.value = "";
      return;
    }

    clearFieldError("screenshot");
    if (screenshotPreview) URL.revokeObjectURL(screenshotPreview);
    setScreenshotFile(file);
    setScreenshotPreview(URL.createObjectURL(file));
  };

  const handleRemoveScreenshot = () => {
    if (screenshotPreview) URL.revokeObjectURL(screenshotPreview);
    setScreenshotFile(null);
    setScreenshotPreview(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
    clearFieldError("screenshot");
  };

  const validate = (): boolean => {
    const nextErrors: Record<string, string> = {};
    const trimmedTitle = title.trim();
    const trimmedDesc = description.trim();
    const trimmedEmail = email.trim();

    if (trimmedTitle.length < 3) {
      nextErrors.title = "Please enter a title (at least 3 characters).";
    }
    if (trimmedDesc.length < 10) {
      nextErrors.description = "Please provide more detail (at least 10 characters).";
    }
    if (trimmedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      nextErrors.email = "Please enter a valid email address.";
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitError("");

    if (!validate()) return;

    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append("category", category);
      formData.append("title", title.trim());
      formData.append("description", description.trim());
      if (email.trim()) formData.append("email", email.trim());

      if (category === "bug") {
        formData.append("severity", severity);
        if (tryingToDo.trim()) formData.append("tryingToDo", tryingToDo.trim());
        if (reproductionSteps.trim()) formData.append("reproductionSteps", reproductionSteps.trim());
        if (expectedBehaviour.trim()) formData.append("expectedBehaviour", expectedBehaviour.trim());
        if (actualBehaviour.trim()) formData.append("actualBehaviour", actualBehaviour.trim());
      } else if (category === "feature") {
        if (featureProblem.trim()) formData.append("featureProblem", featureProblem.trim());
        if (featureUseCase.trim()) formData.append("featureUseCase", featureUseCase.trim());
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

  const handleResetForAnother = () => {
    setSubmittedRef(null);
    setTitle("");
    setDescription("");
    setTryingToDo("");
    setReproductionSteps("");
    setExpectedBehaviour("");
    setActualBehaviour("");
    setFeatureProblem("");
    setFeatureUseCase("");
    handleRemoveScreenshot();
    setErrors({});
    setSubmitError("");
  };

  if (submittedRef) {
    return (
      <div className="fs-feedback-success-card" role="status">
        <div className="fs-feedback-success-icon">
          <CheckCircle2 size={32} />
        </div>
        <h3>Thank you for helping improve FileShare!</h3>
        <p>
          Your report has been received and stored securely for review.
        </p>
        <div className="fs-feedback-ref-pill">
          <span>Submission Reference ID</span>
          <strong>{submittedRef}</strong>
        </div>
        <div className="fs-feedback-success-actions">
          <button
            type="button"
            className="fs-fb-btn-secondary"
            onClick={handleResetForAnother}
          >
            Submit Another
          </button>
          {onCancel && (
            <button
              type="button"
              className="fs-fb-btn-primary"
              onClick={onCancel}
            >
              Done
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <form className={`fs-feedback-form ${compact ? "is-compact" : ""}`} onSubmit={handleSubmit} noValidate>
      {/* Category Segmented Controls */}
      <div className="fs-fb-field">
        <label className="fs-fb-label">Category *</label>
        <div className="fs-fb-category-grid" role="radiogroup" aria-label="Feedback category">
          <button
            type="button"
            role="radio"
            aria-checked={category === "bug"}
            className={`fs-fb-cat-btn ${category === "bug" ? "active" : ""}`}
            onClick={() => setCategory("bug")}
          >
            <Bug size={16} />
            <span>Report a Bug</span>
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={category === "feature"}
            className={`fs-fb-cat-btn ${category === "feature" ? "active" : ""}`}
            onClick={() => setCategory("feature")}
          >
            <Lightbulb size={16} />
            <span>Suggest a Feature</span>
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={category === "general"}
            className={`fs-fb-cat-btn ${category === "general" ? "active" : ""}`}
            onClick={() => setCategory("general")}
          >
            <MessageSquare size={16} />
            <span>General Feedback</span>
          </button>
        </div>
      </div>

      {/* Title */}
      <div className="fs-fb-field">
        <label className="fs-fb-label" htmlFor="fb-title">
          {category === "feature" ? "Feature title *" : "Title *"}
        </label>
        <input
          id="fb-title"
          type="text"
          className={`fs-fb-input ${errors.title ? "has-error" : ""}`}
          placeholder={
            category === "bug"
              ? "e.g., Upload modal closes without showing error"
              : category === "feature"
              ? "e.g., Add folder organization inside groups"
              : "Brief summary of your feedback"
          }
          value={title}
          maxLength={160}
          onChange={(e) => {
            setTitle(e.target.value);
            clearFieldError("title");
          }}
        />
        {errors.title && <span className="fs-fb-error">{errors.title}</span>}
      </div>

      {/* Description */}
      <div className="fs-fb-field">
        <label className="fs-fb-label" htmlFor="fb-description">
          {category === "feature" ? "Feature description *" : "Description *"}
        </label>
        <textarea
          id="fb-description"
          rows={3}
          className={`fs-fb-textarea ${errors.description ? "has-error" : ""}`}
          placeholder={
            category === "bug"
              ? "Describe what went wrong in detail..."
              : category === "feature"
              ? "Describe how this feature should work..."
              : "Share your thoughts, suggestions, or questions..."
          }
          value={description}
          maxLength={5000}
          onChange={(e) => {
            setDescription(e.target.value);
            clearFieldError("description");
          }}
        />
        {errors.description && <span className="fs-fb-error">{errors.description}</span>}
      </div>

      {/* Conditional Bug Fields */}
      {category === "bug" && (
        <div className="fs-fb-conditional-box">
          <div className="fs-fb-row-2">
            <div className="fs-fb-field">
              <label className="fs-fb-label" htmlFor="fb-severity">Severity</label>
              <select
                id="fb-severity"
                className="fs-fb-select"
                value={severity}
                onChange={(e) => setSeverity(e.target.value as BugSeverity)}
              >
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
                <option value="Critical">Critical</option>
              </select>
            </div>
            <div className="fs-fb-field">
              <label className="fs-fb-label" htmlFor="fb-trying">What were you trying to do?</label>
              <input
                id="fb-trying"
                type="text"
                className="fs-fb-input"
                placeholder="e.g., Previewing a PDF in group workspace"
                value={tryingToDo}
                maxLength={1000}
                onChange={(e) => setTryingToDo(e.target.value)}
              />
            </div>
          </div>

          <div className="fs-fb-field">
            <label className="fs-fb-label" htmlFor="fb-steps">Steps to reproduce</label>
            <textarea
              id="fb-steps"
              rows={2}
              className="fs-fb-textarea"
              placeholder="1. Go to... 2. Click... 3. Observe..."
              value={reproductionSteps}
              maxLength={3000}
              onChange={(e) => setReproductionSteps(e.target.value)}
            />
          </div>

          <div className="fs-fb-row-2">
            <div className="fs-fb-field">
              <label className="fs-fb-label" htmlFor="fb-expected">Expected behaviour</label>
              <input
                id="fb-expected"
                type="text"
                className="fs-fb-input"
                placeholder="What should have happened"
                value={expectedBehaviour}
                maxLength={1500}
                onChange={(e) => setExpectedBehaviour(e.target.value)}
              />
            </div>
            <div className="fs-fb-field">
              <label className="fs-fb-label" htmlFor="fb-actual">Actual behaviour</label>
              <input
                id="fb-actual"
                type="text"
                className="fs-fb-input"
                placeholder="What actually happened"
                value={actualBehaviour}
                maxLength={1500}
                onChange={(e) => setActualBehaviour(e.target.value)}
              />
            </div>
          </div>

          <div className="fs-fb-tech-strip">
            <span>Auto-captured context:</span>
            <code>{techContext.browserInfo}</code>
            <code>{techContext.operatingSystem}</code>
            <code>{techContext.screenDimensions}</code>
            <code>{techContext.currentRoute}</code>
          </div>
        </div>
      )}

      {/* Conditional Feature Fields */}
      {category === "feature" && (
        <div className="fs-fb-conditional-box">
          <div className="fs-fb-field">
            <label className="fs-fb-label" htmlFor="fb-problem">Problem the feature would solve</label>
            <textarea
              id="fb-problem"
              rows={2}
              className="fs-fb-textarea"
              placeholder="What workflow bottleneck or issue does this address?"
              value={featureProblem}
              maxLength={2000}
              onChange={(e) => setFeatureProblem(e.target.value)}
            />
          </div>
          <div className="fs-fb-field">
            <label className="fs-fb-label" htmlFor="fb-usecase">Optional use-case / example</label>
            <input
              id="fb-usecase"
              type="text"
              className="fs-fb-input"
              placeholder="e.g., Organizing semester notes by subject inside a study group"
              value={featureUseCase}
              maxLength={2000}
              onChange={(e) => setFeatureUseCase(e.target.value)}
            />
          </div>
        </div>
      )}

      {/* Email & Screenshot Row */}
      <div className="fs-fb-row-2">
        <div className="fs-fb-field">
          <label className="fs-fb-label" htmlFor="fb-email">
            Email address {user ? "(prefilled)" : "(optional)"}
          </label>
          <input
            id="fb-email"
            type="email"
            className={`fs-fb-input ${errors.email ? "has-error" : ""}`}
            placeholder="you@example.com"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              clearFieldError("email");
            }}
          />
          {errors.email && <span className="fs-fb-error">{errors.email}</span>}
        </div>

        <div className="fs-fb-field">
          <label className="fs-fb-label">Screenshot (PNG, JPG, WebP · max 5 MB)</label>
          {screenshotPreview ? (
            <div className="fs-fb-screenshot-preview">
              <img src={screenshotPreview} alt="Screenshot preview" />
              <span className="fs-fb-screenshot-name">{screenshotFile?.name}</span>
              <button
                type="button"
                className="fs-fb-remove-shot"
                onClick={handleRemoveScreenshot}
                title="Remove screenshot"
                aria-label="Remove screenshot"
              >
                <X size={14} />
              </button>
            </div>
          ) : (
            <label className="fs-fb-upload-btn">
              <Upload size={15} />
              <span>Attach Screenshot</span>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleFileChange}
                hidden
              />
            </label>
          )}
          {errors.screenshot && <span className="fs-fb-error">{errors.screenshot}</span>}
        </div>
      </div>

      {submitError && (
        <div className="fs-fb-submit-alert" role="alert">
          <AlertCircle size={16} />
          <span>{submitError}</span>
        </div>
      )}

      <div className="fs-fb-actions">
        {onCancel && (
          <button
            type="button"
            className="fs-fb-btn-secondary"
            onClick={onCancel}
            disabled={submitting}
          >
            Cancel
          </button>
        )}
        <button
          type="submit"
          className="fs-fb-btn-primary"
          disabled={submitting}
        >
          {submitting ? "Submitting..." : "Submit Feedback"}
        </button>
      </div>
    </form>
  );
}
