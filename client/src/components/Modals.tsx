import React, { useState, useRef, useEffect, useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Upload, Folder, CloudUpload, X, FileText, Loader2, Trash2, Bell, Users, RotateCcw, Plus, AlertCircle } from "lucide-react";
import { Icon, Avatar } from "./Icons";
import { Group, FileItem, User, ActivityItem, api, getUserInfo } from "../services/api";
import { generateClientThumbnail } from "../utils/clientThumbnail";
import { saveCachedThumbnailBlob } from "../utils/thumbnailCache";
import { useToast } from "./Toast/ToastContext";

// 1. Create Group Modal
export function CreateGroupModal({
  isOpen,
  onClose,
  onCreate,
}: {
  isOpen: boolean;
  onClose: () => void;
  onCreate: (name: string, description: string) => Promise<any>;
}) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !loading) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, loading, onClose]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    if (!name.trim()) {
      setError("Please enter a group name");
      return;
    }
    setLoading(true);
    setError("");
    try {
      await onCreate(name.trim(), description.trim());
      setName("");
      setDescription("");
      onClose();
    } catch (err: any) {
      setError(err.message || "Failed to create group");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={loading ? undefined : onClose}>
      <div
        className="modal-card create-group-modal-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-group-modal-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="create-group-modal-header">
          <div className="create-group-modal-header-left">
            <div className="create-group-modal-icon-box" aria-hidden="true">
              <Plus size={22} strokeWidth={2.4} color="#FF8500" />
            </div>
            <span className="create-group-modal-vsep" aria-hidden="true" />
            <h3 id="create-group-modal-title">Create New Group</h3>
          </div>
          <button
            type="button"
            className="create-group-modal-close-btn"
            onClick={onClose}
            disabled={loading}
            aria-label="Close create group modal"
          >
            <X size={20} />
          </button>
        </div>

        {error && <div className="modal-error-banner">{error}</div>}

        <form onSubmit={handleSubmit} className="create-group-modal-form">
          <div className="create-group-modal-field">
            <label htmlFor="create-group-name-input">Group Name *</label>
            <input
              id="create-group-name-input"
              type="text"
              className="create-group-modal-input"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., CSE Team"
              disabled={loading}
              autoFocus
            />
          </div>

          <div className="create-group-modal-field">
            <label htmlFor="create-group-desc-input">Description (Optional)</label>
            <textarea
              id="create-group-desc-input"
              className="create-group-modal-textarea"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g., Group details"
              maxLength={500}
              disabled={loading}
            />
          </div>

          <div className="create-group-modal-footer">
            <button
              type="button"
              className="create-group-modal-btn-cancel"
              onClick={onClose}
              disabled={loading}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="create-group-modal-btn-submit"
              disabled={loading || !name.trim()}
            >
              {loading ? (
                <span className="create-group-modal-btn-loading">
                  <Loader2 size={16} className="fs-toast-spin" />
                  <span>Creating...</span>
                </span>
              ) : (
                <span>Create Group</span>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// 2. Join Group Modal
export function JoinGroupModal({
  isOpen,
  onClose,
  onJoin,
}: {
  isOpen: boolean;
  onClose: () => void;
  onJoin: (inviteCode: string) => Promise<any>;
}) {
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!isOpen) {
      setCode("");
      setError("");
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !loading) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, loading, onClose]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    if (!code.trim()) {
      setError("Please enter the invite code.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      await onJoin(code.trim().toUpperCase());
      setCode("");
      onClose();
    } catch (err: any) {
      const rawMessage = typeof err?.message === "string" ? err.message.trim() : "";
      if (/invalid invite code/i.test(rawMessage)) {
        setError("Invalid invite code. Please check and try again.");
      } else {
        setError(rawMessage || "Failed to join group. Please try again.");
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={loading ? undefined : onClose}>
      <div
        className="modal-card join-group-modal-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="join-group-modal-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="join-group-modal-header">
          <div className="join-group-modal-header-left">
            <div className="join-group-modal-icon-box" aria-hidden="true">
              <Users size={22} strokeWidth={2} color="#FFFFFF" />
            </div>
            <span className="join-group-modal-vsep" aria-hidden="true" />
            <h3 id="join-group-modal-title">Join a Group</h3>
          </div>
          <button
            type="button"
            className="join-group-modal-close-btn"
            onClick={onClose}
            disabled={loading}
            aria-label="Close join group modal"
          >
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="join-group-modal-form" noValidate>
          <div className="join-group-modal-field">
            <label htmlFor="join-group-code-input">Group Invite Code</label>
            <input
              id="join-group-code-input"
              type="text"
              className={`join-group-modal-input${error ? " is-error" : ""}`}
              value={code}
              onChange={(e) => {
                setCode(e.target.value.toUpperCase());
                if (error) setError("");
              }}
              placeholder="e.g., C5SX8K2P"
              maxLength={12}
              autoComplete="off"
              disabled={loading}
              aria-invalid={Boolean(error)}
              aria-describedby={error ? "join-group-code-error" : undefined}
              autoFocus
            />
            {error && (
              <div id="join-group-code-error" className="join-group-modal-error" role="alert">
                <AlertCircle size={15} strokeWidth={2.2} aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}
          </div>

          <div className="join-group-modal-footer">
            <button
              type="button"
              className="join-group-modal-btn-cancel"
              onClick={onClose}
              disabled={loading}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="join-group-modal-btn-submit"
              disabled={loading || !code.trim()}
            >
              {loading ? (
                <span className="join-group-modal-btn-loading">
                  <Loader2 size={16} className="fs-toast-spin" />
                  <span>Joining...</span>
                </span>
              ) : (
                <span>Join Group</span>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// 3. Upload File Modal
export function UploadModal({
  isOpen,
  onClose,
  groups,
  defaultGroupId,
  targetGroup,
  onSuccess,
}: {
  isOpen: boolean;
  onClose: () => void;
  groups: Group[];
  defaultGroupId?: string;
  targetGroup?: Group | null;
  onSuccess: () => void;
}) {
  const initialGroupId = defaultGroupId || targetGroup?.id || (targetGroup as any)?._id || (groups[0]?.id || (groups[0] as any)?._id || "");
  const [groupId, setGroupId] = useState(initialGroupId);
  const { showToast, updateToast } = useToast();
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [isDragOver, setIsDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      const activeId = defaultGroupId || targetGroup?.id || (targetGroup as any)?._id || (groups[0]?.id || (groups[0] as any)?._id || "");
      setGroupId(activeId);
      setFile(null);
      setError("");
    }
  }, [isOpen, defaultGroupId, targetGroup, groups]);

  if (!isOpen) return null;

  const activeGroup = targetGroup || groups.find((g) => (g.id || (g as any)._id) === groupId) || null;

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(true);
  };

  const handleDragLeave = () => {
    setIsDragOver(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      setFile(e.dataTransfer.files[0]);
    }
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetId = groupId || defaultGroupId || targetGroup?.id || (targetGroup as any)?._id;
    if (!targetId) {
      setError("Please choose a target group");
      return;
    }
    if (!file) {
      setError("Please select a file to upload");
      return;
    }

    setLoading(true);
    setError("");
    const uploadingFile = file;
    const toastId = showToast({
      type: "loading",
      title: "Uploading your document",
      message: `Uploading "${uploadingFile.name}"...`,
      duration: 0,
    });
    try {
      const thumbnailBlob = await generateClientThumbnail(uploadingFile);
      const uploadRes = await api.uploadFile(targetId, uploadingFile, thumbnailBlob);
      const uploadedId = uploadRes?.file?.id || uploadRes?.file?._id;
      const activeUserId = getUserInfo()?.id || getUserInfo()?._id;
      if (
        thumbnailBlob &&
        uploadedId &&
        activeUserId &&
        uploadRes?.file?.thumbnailStatus === "completed"
      ) {
        await saveCachedThumbnailBlob(
          activeUserId,
          uploadedId,
          uploadRes.file.thumbnailVersion || 1,
          thumbnailBlob
        );
      }
      updateToast(toastId, {
        type: "success",
        title: "File uploaded",
        message: `"${uploadingFile.name}" is now available in the group.`,
      });
      setFile(null);
      onSuccess();
      onClose();
    } catch (err: any) {
      const msg = err.message || "Failed to upload file";
      setError(msg);
      updateToast(toastId, {
        type: "error",
        title: "File upload failed",
        message: msg,
        action: {
          label: "Retry",
          onClick: () => {
            handleUpload({ preventDefault: () => {} } as React.FormEvent);
          },
        },
      });
    } finally {
      setLoading(false);
    }
  };

  const formatFileSize = (bytes: number) => {
    if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  const fileExtension = file?.name.split(".").pop()?.toUpperCase() || "";

  return (
    <div className="modal-overlay" onClick={loading ? undefined : onClose}>
      <div className="modal-card upload-modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="upload-modal-header">
          <div className="upload-modal-title-group">
            <div className="upload-modal-icon" aria-hidden="true">
              <Upload size={20} strokeWidth={2.2} />
            </div>
            <span className="upload-modal-vsep" aria-hidden="true" />
            <div className="upload-modal-headings">
              <h3>{activeGroup ? `Upload File to ${activeGroup.name}` : "Upload File to Group"}</h3>
              <p>
                {activeGroup
                  ? `File will be uploaded directly to ${activeGroup.name}`
                  : "Share notes, documents, slides, or archives with group members"}
              </p>
            </div>
          </div>
          <button
            type="button"
            className="upload-modal-close-btn"
            onClick={onClose}
            disabled={loading}
            aria-label="Close upload modal"
          >
            <X size={18} />
          </button>
        </div>

        {error && <div className="modal-error-banner">{error}</div>}

        <form onSubmit={handleUpload} className="upload-modal-form">
          {activeGroup ? (
            <div className="upload-modal-field">
              <label>Target Group</label>
              <div className="upload-modal-group-box">
                <Folder size={17} color="#FFFFFF" />
                <span className="upload-modal-group-name">{activeGroup.name}</span>
              </div>
            </div>
          ) : (
            <div className="upload-modal-field">
              <label>Select Target Group *</label>
              <select
                className="upload-modal-select"
                value={groupId}
                onChange={(e) => setGroupId(e.target.value)}
                required
              >
                <option value="" disabled>Choose a group...</option>
                {groups.map((grp) => {
                  const gid = grp.id || (grp as any)._id;
                  return (
                    <option key={gid} value={gid}>
                      {grp.name} ({grp.role === "admin" ? "Admin" : "Member"})
                    </option>
                  );
                })}
              </select>
            </div>
          )}

          <div className="upload-modal-field">
            <label>File *</label>
            <div
              className={`upload-modal-dropzone ${isDragOver ? "dragover" : ""} ${file ? "has-file" : ""}`}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              onClick={() => !loading && fileInputRef.current?.click()}
            >
              <input
                type="file"
                ref={fileInputRef}
                style={{ display: "none" }}
                onChange={(e) => setFile(e.target.files?.[0] || null)}
              />

              {file ? (
                <div className="upload-modal-selected">
                  <div className="upload-modal-selected-icon">
                    <FileText size={22} color="#FF8500" />
                  </div>
                  <div className="upload-modal-selected-meta">
                    <strong title={file.name}>{file.name}</strong>
                    <span>
                      {fileExtension ? `${fileExtension} · ` : ""}
                      {formatFileSize(file.size)}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="upload-modal-remove-file"
                    disabled={loading}
                    onClick={(e) => {
                      e.stopPropagation();
                      setFile(null);
                      if (fileInputRef.current) fileInputRef.current.value = "";
                    }}
                    title="Remove selected file"
                  >
                    <X size={15} />
                    <span>Remove</span>
                  </button>
                </div>
              ) : (
                <>
                  <div className="upload-modal-cloud-icon" aria-hidden="true">
                    <svg width="46" height="36" viewBox="0 0 48 36" fill="none" xmlns="http://www.w3.org/2000/svg">
                      <path
                        d="M38.7 15.08C37.38 8.38 31.48 3.33 24.4 3.33C18.78 3.33 13.88 6.52 11.44 11.18C5.62 11.8 1.07 16.72 1.07 22.7C1.07 29.1 6.26 34.3 12.67 34.3H37.8C43.1 34.3 47.4 30 47.4 24.7C47.4 19.63 43.46 15.52 38.7 15.08ZM27.3 20.8V27.6H21.1V20.8H16.2L24.2 12.8L32.2 20.8H27.3Z"
                        fill="#FFFFFF"
                      />
                    </svg>
                  </div>
                  <div className="upload-modal-drop-text">
                    <strong>Drag and drop your file here</strong>
                    <span>or click to browse from your computer</span>
                  </div>
                </>
              )}
            </div>
          </div>

          <div className="upload-modal-footer">
            <button
              type="button"
              className="upload-modal-btn-cancel"
              onClick={onClose}
              disabled={loading}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="upload-modal-btn-submit"
              disabled={loading || !file || !groupId}
            >
              {loading ? (
                <span className="upload-modal-btn-loading">
                  <Loader2 size={15} className="fs-toast-spin" />
                  <span>Uploading...</span>
                </span>
              ) : (
                <span>Upload File</span>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// 4. File Preview Modal
export function PreviewModal({
  file,
  onClose,
}: {
  file: FileItem | null;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewType, setPreviewType] = useState<string>("unsupported");
  const [previewHtml, setPreviewHtml] = useState<string | null>(null);
  const [previewSlides, setPreviewSlides] = useState<{ slideNumber: number; title: string; bullets: string[] }[] | null>(null);
  const [previewText, setPreviewText] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  React.useEffect(() => {
    if (!file) {
      setPreviewUrl(null);
      setPreviewHtml(null);
      setPreviewSlides(null);
      setPreviewText(null);
      setPreviewError(null);
      return;
    }
    let isMounted = true;
    setLoading(true);
    setPreviewUrl(null);
    setPreviewHtml(null);
    setPreviewSlides(null);
    setPreviewText(null);
    setPreviewError(null);

    api.getPreview(file.id || file._id)
      .then((res) => {
        if (!isMounted) return;
        setPreviewUrl(res.previewUrl);
        setPreviewType(res.previewType || "unsupported");
        setPreviewHtml(res.previewHtml || null);
        setPreviewSlides(res.previewSlides || null);
        setPreviewText(res.previewText || null);
      })
      .catch((err) => {
        console.warn("Could not fetch preview:", err);
        if (isMounted) setPreviewError(err?.message || "Failed to load file preview");
        // Sync UI immediately if the file was pruned from cloud storage
        if (err?.message?.toLowerCase().includes("cloud storage")) {
          queryClient.invalidateQueries({ queryKey: ["group-files"] });
          queryClient.invalidateQueries({ queryKey: ["groups"] });
        }
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [file]);

  if (!file) return null;

  const isPdf = previewType === "pdf" || file.mimeType?.toLowerCase().includes("pdf") || file.originalName.toLowerCase().endsWith(".pdf");
  const isImage = previewType === "image" || file.mimeType?.toLowerCase().startsWith("image/") || /\.(jpg|jpeg|png|gif|webp|svg|bmp)$/i.test(file.originalName);
  const downloadUrl = api.getDownloadUrl(file.id || file._id);

  return (
    <div className="modal-overlay preview" onClick={onClose}>
      <div className="preview-container" onClick={(e) => e.stopPropagation()}>
        <div className="preview-header">
          <div className="preview-file-meta">
            <button className="preview-back-btn" onClick={onClose} title="Close Preview">
              <Icon name="arrowLeft" size={18} />
            </button>
            <div>
              <strong
                className="preview-filename"
                draggable
                title="Drag file name to a new tab or window to open"
                onDragStart={(e) => {
                  const fileId = file.id || file._id;
                  const url = `${window.location.origin}/app/preview/${fileId}`;
                  e.dataTransfer.effectAllowed = "copyLink";
                  e.dataTransfer.setData("text/uri-list", url);
                  e.dataTransfer.setData("text/plain", url);
                }}
              >
                {file.originalName}
              </strong>
              <div className="preview-submeta">
                <span className="badge-group">{file.groupId?.name || "Group"}</span>
                <span>Uploaded by {file.uploadedBy?.name || "Member"}</span>
                <span>{file.size}</span>
              </div>
            </div>
          </div>

          <div className="preview-actions">
            {previewUrl && isPdf && (
              <a
                href={previewUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-secondary"
                style={{ display: "inline-flex", alignItems: "center", gap: 6, textDecoration: "none", padding: "7px 12px", borderRadius: 8 }}
              >
                <Icon name="eye" size={15} />
                <span>Open in Tab</span>
              </a>
            )}
            <a
              href={downloadUrl}
              className="btn-primary"
              style={{ display: "inline-flex", alignItems: "center", gap: 6, textDecoration: "none" }}
              download={file.originalName}
            >
              <Icon name="download" size={15} />
              <span>Download</span>
            </a>
            <button className="modal-close-btn" onClick={onClose}>
              <Icon name="x" size={18} />
            </button>
          </div>
        </div>

        <div className="preview-body">
          {loading ? (
            <div className="preview-loading">
              <div className="spinner" />
              <span>Loading preview...</span>
            </div>
          ) : previewError ? (
            <div className="preview-unavailable">
              <div className="unavailable-icon">
                <Icon name="fileText" size={32} />
              </div>
              <h3>Could not load preview</h3>
              <p>{previewError}</p>
            </div>
          ) : isPdf && previewUrl ? (
            <iframe
              src={previewUrl}
              title={file.originalName}
              className="preview-iframe"
            />
          ) : isImage && previewUrl ? (
            <div className="preview-image-wrap">
              <img src={previewUrl} alt={file.originalName} />
            </div>
          ) : previewType === "html" && previewHtml !== null ? (
            <div className="preview-docx-wrap">
              <div
                className="preview-docx-sheet"
                dangerouslySetInnerHTML={{ __html: previewHtml || "<p>Document appears empty.</p>" }}
              />
            </div>
          ) : previewType === "slides" && previewSlides ? (
            <div className="preview-slides-deck">
              {previewSlides.length === 0 ? (
                <div className="preview-unavailable">
                  <h3>No slide text found</h3>
                  <p>Download the presentation to view embedded media slides.</p>
                </div>
              ) : (
                previewSlides.map((slide) => (
                  <div key={slide.slideNumber} className="preview-slide-card">
                    <div className="preview-slide-num">Slide {slide.slideNumber}</div>
                    <h3 className="preview-slide-title">{slide.title}</h3>
                    {slide.bullets.length > 0 && (
                      <ul className="preview-slide-bullets">
                        {slide.bullets.map((b, idx) => (
                          <li key={idx}>{b}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                ))
              )}
            </div>
          ) : previewType === "text" && previewText !== null ? (
            <div className="preview-code-wrap">
              <pre className="preview-code-viewer">{previewText}</pre>
            </div>
          ) : (
            <div className="preview-unavailable">
              <div className="unavailable-icon">
                <Icon name="fileText" size={32} />
              </div>
              <h3>Preview unavailable for this format</h3>
              <p>This file type cannot be previewed directly in the browser.</p>
              <a
                href={downloadUrl}
                className="btn-primary"
                style={{ marginTop: 16, display: "inline-flex", alignItems: "center", gap: 8, textDecoration: "none" }}
                download={file.originalName}
              >
                <Icon name="download" size={16} />
                <span>Download {file.originalName}</span>
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// 5. Delete Confirmation Modal
function renderHighlightedMessage(msg: string) {
  const parts = msg.split(/("[^"]+")/g);
  return parts.map((part, idx) =>
    part.startsWith('"') && part.endsWith('"') ? (
      <strong key={idx} className="delete-modal-filename">
        {part}
      </strong>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    )
  );
}

export function DeleteModal({
  isOpen,
  title,
  message,
  confirmLabel = "Delete",
  onConfirm,
  onClose,
  loading = false,
}: {
  isOpen: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  onConfirm: () => void;
  onClose: () => void;
  loading?: boolean;
}) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !loading) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, loading, onClose]);

  if (!isOpen) return null;

  return (
    <div className="modal-overlay" onClick={loading ? undefined : onClose}>
      <div
        className="modal-card delete-modal-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="delete-modal-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="delete-modal-header">
          <div className="delete-modal-header-left">
            <div className="delete-modal-icon-box" aria-hidden="true">
              <Trash2 size={21} strokeWidth={2} color="#FFFFFF" />
            </div>
            <span className="delete-modal-vsep" aria-hidden="true" />
            <div className="delete-modal-headings">
              <h3 id="delete-modal-title">{title}</h3>
              <p>This action cannot be undone</p>
            </div>
          </div>
          <button
            type="button"
            className="delete-modal-close-btn"
            onClick={onClose}
            disabled={loading}
            aria-label="Close confirmation modal"
          >
            <X size={18} />
          </button>
        </div>

        <div className="delete-modal-message">
          {renderHighlightedMessage(message)}
        </div>

        <div className="delete-modal-footer">
          <button
            type="button"
            className="delete-modal-btn-cancel"
            onClick={onClose}
            disabled={loading}
          >
            Cancel
          </button>
          <button
            type="button"
            className="delete-modal-btn-danger"
            onClick={onConfirm}
            disabled={loading}
          >
            {loading ? (
              <span className="delete-modal-btn-loading">
                <Loader2 size={18} className="fs-toast-spin" />
                <span>Deleting...</span>
              </span>
            ) : (
              <span>{confirmLabel}</span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

// 6. User Settings Modal
export function SettingsModal({
  isOpen,
  onClose,
  user,
  onUpdateUser,
}: {
  isOpen: boolean;
  onClose: () => void;
  user: User | null;
  onUpdateUser: (updatedUser: User) => void;
}) {
  const [name, setName] = useState(user?.name || "");
  const [avatar, setAvatar] = useState(user?.avatar || "");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (user) {
      setName(user.name || "");
      setAvatar(user.avatar || "");
    }
  }, [user, isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setMessage("");
    setError("");

    try {
      const updateData: any = {};
      if (name.trim()) updateData.name = name.trim();
      if (avatar !== undefined) updateData.avatar = avatar.trim();
      if (password.trim()) updateData.password = password;

      const res = await api.updateProfile(updateData);
      onUpdateUser(res.user);
      setPassword("");
      setMessage("Profile settings updated successfully!");
      setTimeout(() => {
        setMessage("");
        onClose();
      }, 1200);
    } catch (err: any) {
      setError(err.message || "Failed to update profile");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-card" style={{ maxWidth: 460 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div className="modal-title-wrap">
            <div className="modal-icon-badge blue">
              <Icon name="settings" size={18} />
            </div>
            <div>
              <h3>Account Settings</h3>
              <p>Manage your profile and account preferences</p>
            </div>
          </div>
          <button className="modal-close-btn" onClick={onClose} disabled={loading}>
            <Icon name="x" size={16} />
          </button>
        </div>

        {message && <div className="modal-success-banner">{message}</div>}
        {error && <div className="modal-error-banner">{error}</div>}

        <form onSubmit={handleSubmit}>
          <div className="profile-avatar-preview-row" style={{ display: "flex", alignItems: "center", gap: 14, margin: "16px 0" }}>
            <Avatar name={name || user?.name} avatarUrl={avatar || user?.avatar} size={48} />
            <div className="form-group" style={{ flex: 1, margin: 0 }}>
              <label>Avatar Image URL</label>
              <input
                type="url"
                value={avatar}
                onChange={(e) => setAvatar(e.target.value)}
                placeholder="https://example.com/photo.jpg"
              />
            </div>
          </div>

          <div className="form-group">
            <label>Full Name *</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <div className="form-group">
            <label>Email</label>
            <input
              type="email"
              disabled
              value={user?.email || ""}
              style={{ opacity: 0.65, cursor: "not-allowed" }}
            />
          </div>

          <div className="form-group">
            <label>New Password (Optional)</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Leave blank to keep current password"
            />
          </div>

          <div className="modal-footer">
            <button type="button" className="btn-secondary" onClick={onClose} disabled={loading}>
              Cancel
            </button>
            <button type="submit" className="btn-primary" disabled={loading || !name.trim()}>
              {loading ? "Saving..." : "Save Changes"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// 7. Notifications Modal (Cursor-Based Infinite Scroll + Approved Black/Orange UI)
function renderNotificationActionText(act: ActivityItem) {
  const actorName = act.userId?.name || "Member";
  const groupName = act.groupId?.name || "Group";
  const fileName = act.fileId?.originalName;

  let verb = "updated";
  if (act.action === "uploaded_file") verb = "uploaded";
  else if (act.action === "deleted_file") verb = "deleted";
  else if (act.action === "joined_group") verb = "joined";
  else if (act.action === "created_group") verb = "created";
  else if (act.action === "removed_member") verb = "removed a member from";

  return (
    <>
      <strong>{actorName}</strong> {verb}{" "}
      {fileName ? `"${fileName}" ` : ""}
      in <strong>{groupName}</strong>
    </>
  );
}

function NotificationCardIcon({ action }: { action: ActivityItem["action"] }) {
  if (action === "uploaded_file") return <Upload size={18} strokeWidth={2} color="#FFFFFF" />;
  if (action === "deleted_file") return <Trash2 size={18} strokeWidth={2} color="#FFFFFF" />;
  return <Users size={18} strokeWidth={2} color="#FFFFFF" />;
}

export function NotificationsModal({
  isOpen,
  onClose,
}: {
  isOpen: boolean;
  onClose: () => void;
}) {
  const [notifications, setNotifications] = useState<ActivityItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(true);
  const [initialLoading, setInitialLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isFetchingRef = useRef(false);
  const abortControllerRef = useRef<AbortController | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  const fetchPage = useCallback(async (cursorToUse: string | null, isInitial: boolean) => {
    if (isFetchingRef.current) return;
    isFetchingRef.current = true;
    setError(null);
    if (isInitial) setInitialLoading(true);
    else setLoadingMore(true);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const data = await api.getNotifications(5, cursorToUse, controller.signal);
      if (controller.signal.aborted) return;

      setNotifications((prev) => {
        if (isInitial) return data.notifications || [];
        const existingIds = new Set(prev.map((item) => item._id));
        const uniqueNext = (data.notifications || []).filter((item) => !existingIds.has(item._id));
        return [...prev, ...uniqueNext];
      });
      setNextCursor(data.nextCursor ?? null);
      setHasMore(Boolean(data.hasMore));
    } catch (err: any) {
      if (err?.name === "AbortError" || controller.signal.aborted) return;
      setError(err?.message || "Failed to load notifications.");
    } finally {
      isFetchingRef.current = false;
      if (!controller.signal.aborted) {
        if (isInitial) setInitialLoading(false);
        else setLoadingMore(false);
      }
    }
  }, []);

  // Reset & fetch latest 5 whenever modal opens; abort on close/unmount
  useEffect(() => {
    if (!isOpen) {
      abortControllerRef.current?.abort();
      isFetchingRef.current = false;
      setNotifications([]);
      setNextCursor(null);
      setHasMore(true);
      setError(null);
      setInitialLoading(false);
      setLoadingMore(false);
      return;
    }

    setNotifications([]);
    setNextCursor(null);
    setHasMore(true);
    setError(null);
    fetchPage(null, true);

    return () => {
      abortControllerRef.current?.abort();
      isFetchingRef.current = false;
    };
  }, [isOpen, fetchPage]);

  // Escape key dismissal
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  // IntersectionObserver for infinite scrolling inside the modal list
  useEffect(() => {
    if (!isOpen || !hasMore || error || initialLoading) return;
    const rootEl = scrollContainerRef.current;
    const targetEl = sentinelRef.current;
    if (!rootEl || !targetEl) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && hasMore && nextCursor && !isFetchingRef.current && !error) {
          fetchPage(nextCursor, false);
        }
      },
      { root: rootEl, rootMargin: "80px", threshold: 0.01 }
    );

    observer.observe(targetEl);
    return () => observer.disconnect();
  }, [isOpen, hasMore, nextCursor, error, initialLoading, fetchPage]);

  if (!isOpen) return null;

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal-card notif-modal-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="notif-modal-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="notif-modal-header">
          <div className="notif-modal-header-left">
            <div className="notif-modal-bell-box" aria-hidden="true">
              <Bell size={20} strokeWidth={2.1} color="#FF8500" />
            </div>
            <span className="notif-modal-vsep" aria-hidden="true" />
            <div className="notif-modal-headings">
              <h3 id="notif-modal-title">Recent Notifications</h3>
              <p>Activity across all your groups</p>
            </div>
          </div>
          <button
            type="button"
            className="notif-modal-close-x"
            onClick={onClose}
            aria-label="Close notifications"
          >
            <X size={20} />
          </button>
        </div>

        <div className="notif-modal-list" ref={scrollContainerRef}>
          {initialLoading ? (
            <div className="notif-modal-state">
              <Loader2 size={22} className="fs-toast-spin" color="#FF8500" />
              <span>Loading notifications...</span>
            </div>
          ) : notifications.length === 0 && !error ? (
            <div className="notif-modal-empty">
              <div className="notif-modal-empty-icon">
                <Bell size={22} color="#FF8500" />
              </div>
              <strong>No notifications yet</strong>
              <span>Activity from your groups will appear here.</span>
            </div>
          ) : (
            <>
              <div className="notif-modal-cards">
                {notifications.map((act) => (
                  <div key={act._id} className="notif-modal-item">
                    <div className="notif-modal-item-icon" aria-hidden="true">
                      <NotificationCardIcon action={act.action} />
                    </div>
                    <div className="notif-modal-item-body">
                      <div className="notif-modal-item-text">
                        {renderNotificationActionText(act)}
                      </div>
                      <time className="notif-modal-item-time" dateTime={act.createdAt}>
                        {new Date(act.createdAt).toLocaleString(undefined, {
                          dateStyle: "short",
                          timeStyle: "short",
                        })}
                      </time>
                    </div>
                  </div>
                ))}
              </div>

              {loadingMore && (
                <div className="notif-modal-loading-more">
                  <Loader2 size={16} className="fs-toast-spin" color="#FF8500" />
                  <span>Loading more...</span>
                </div>
              )}

              {error && (
                <div className="notif-modal-error-bar">
                  <span>{error}</span>
                  <button
                    type="button"
                    className="notif-modal-retry-btn"
                    onClick={() => fetchPage(nextCursor, notifications.length === 0)}
                  >
                    <RotateCcw size={13} />
                    <span>Retry</span>
                  </button>
                </div>
              )}

              {!hasMore && notifications.length > 5 && !error && (
                <div className="notif-modal-end">You're all caught up.</div>
              )}

              <div ref={sentinelRef} className="notif-modal-sentinel" aria-hidden="true" />
            </>
          )}

          {initialLoading === false && notifications.length === 0 && error && (
            <div className="notif-modal-error-bar">
              <span>{error}</span>
              <button
                type="button"
                className="notif-modal-retry-btn"
                onClick={() => fetchPage(null, true)}
              >
                <RotateCcw size={13} />
                <span>Retry</span>
              </button>
            </div>
          )}
        </div>

        <div className="notif-modal-footer">
          <button type="button" className="notif-modal-btn-close" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
