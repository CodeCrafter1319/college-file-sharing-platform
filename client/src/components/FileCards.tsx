import React from "react";
import { Sparkles, FileText, Clock } from "lucide-react";
import { Icon, Avatar } from "./Icons";
import { FileThumbnail } from "./FileThumbnail";
import { FileItem, api } from "../services/api";

export interface FileCategoryInfo {
  kind: string;
  label: string;
  bg: string;
  color: string;
}

interface FileGridCardProps {
  file: FileItem;
  fileId: string;
  category: FileCategoryInfo;
  isPriority: boolean;
  isMenuOpen: boolean;
  isGroupAdmin: boolean;
  isAiSupported: boolean;
  formattedTime: string;
  onToggleMenu: (fileId: string) => void;
  onCloseMenu: () => void;
  onPreview: (file: FileItem) => void;
  onThrottledPreview: (file: FileItem) => void;
  onDelete: (file: FileItem) => void;
  onDownloadNotify: (fileName: string) => void;
  onDragStart: (e: React.DragEvent<HTMLElement>, fileId: string) => void;
}

export const FileGridCard = React.memo(function FileGridCard({
  file,
  fileId,
  category,
  isPriority,
  isMenuOpen,
  isGroupAdmin,
  isAiSupported,
  formattedTime,
  onToggleMenu,
  onCloseMenu,
  onPreview,
  onThrottledPreview,
  onDelete,
  onDownloadNotify,
  onDragStart,
}: FileGridCardProps) {
  const downloadUrl = api.getDownloadUrl(fileId);

  return (
    <div className={`file-grid-card${isMenuOpen ? " menu-open" : ""}`}>
      {/* Card Top / Thumbnail Area */}
      <div
        className="file-card-preview-area"
        onClick={() => onThrottledPreview(file)}
        title={`Click to preview ${file.originalName}`}
      >
        <FileThumbnail
          file={file}
          kind={category.kind}
          label={category.label}
          bg={category.bg}
          color={category.color}
          priority={isPriority}
        />
      </div>

      {/* Card 3-dot dropdown menu */}
      <div
        className="file-card-menu-wrap"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          className="file-card-menu-trigger"
          onClick={() => onToggleMenu(fileId)}
          title="Actions"
        >
          <Icon name="more" size={15} />
        </button>

        {isMenuOpen && (
          <div className="card-context-menu">
            <button
              className="card-context-item menu-action-hover"
              onClick={() => {
                onCloseMenu();
                onPreview(file);
              }}
            >
              <Icon name="eye" size={14} />
              <span>Preview</span>
            </button>

            <a
              href={downloadUrl}
              download={file.originalName}
              className="card-context-item menu-action-hover"
              onClick={() => {
                onCloseMenu();
                onDownloadNotify(file.originalName);
              }}
            >
              <Icon name="download" size={14} />
              <span>Download</span>
            </a>

            {isAiSupported && (
              <button
                className="card-context-item ai-accent menu-action-hover"
                onClick={() => {
                  onCloseMenu();
                  window.open(`/ai-study/${fileId}`, "_blank", "noopener,noreferrer");
                }}
              >
                <Sparkles size={14} />
                <span>Analyze with AI</span>
              </button>
            )}

            {(file.canDelete || isGroupAdmin) && (
              <>
                <div className="card-context-divider" role="separator" />
                <button
                  className="card-context-item danger"
                  onClick={() => {
                    onCloseMenu();
                    onDelete(file);
                  }}
                >
                  <Icon name="trash" size={14} />
                  <span>Delete</span>
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {/* Card Bottom / File Details */}
      <div className="file-card-details">
        <h4
          className="file-card-filename"
          title={`${file.originalName} (Drag name to a new tab or window to open)`}
          draggable
          onDragStart={(e) => onDragStart(e, fileId)}
          onClick={() => onPreview(file)}
        >
          {file.originalName}
        </h4>

        {/* Uploader Row */}
        <div className="file-card-uploader-row">
          <Avatar
            name={file.uploadedBy?.name}
            avatarUrl={file.uploadedBy?.avatar}
            userId={file.uploadedBy?._id}
            size={20}
          />
          <span className="file-card-uploader-name" title={file.uploadedBy?.name}>
            {file.uploadedBy?.name || "Member"}
          </span>
        </div>

        {/* Size and Time */}
        <div className="file-card-meta-row">
          <span className="file-card-meta-item">
            <FileText size={12} aria-hidden="true" />
            <span>{file.size}</span>
          </span>
          <span aria-hidden="true">·</span>
          <span className="file-card-meta-item">
            <Clock size={12} aria-hidden="true" />
            <span>{formattedTime}</span>
          </span>
        </div>
      </div>
    </div>
  );
});

interface FileListRowProps {
  file: FileItem;
  fileId: string;
  category: FileCategoryInfo;
  isGroupAdmin: boolean;
  isAiSupported: boolean;
  formattedTime: string;
  onPreview: (file: FileItem) => void;
  onDelete: (file: FileItem) => void;
  onDownloadNotify: (fileName: string) => void;
  onDragStart: (e: React.DragEvent<HTMLElement>, fileId: string) => void;
}

export const FileListRow = React.memo(function FileListRow({
  file,
  fileId,
  category,
  isGroupAdmin,
  isAiSupported,
  formattedTime,
  onPreview,
  onDelete,
  onDownloadNotify,
  onDragStart,
}: FileListRowProps) {
  const downloadUrl = api.getDownloadUrl(fileId);

  return (
    <div className="file-list-row">
      <div className="col-name file-list-name-col" onClick={() => onPreview(file)}>
        <span
          className="file-list-badge"
          style={{ backgroundColor: category.bg, color: category.color }}
        >
          {category.label}
        </span>
        <span
          className="file-name-text"
          title={`${file.originalName} (Drag name to a new tab or window to open)`}
          draggable
          onDragStart={(e) => onDragStart(e, fileId)}
        >
          {file.originalName}
        </span>
      </div>

      <div className="col-uploader file-list-uploader-col">
        <Avatar
          name={file.uploadedBy?.name}
          avatarUrl={file.uploadedBy?.avatar}
          userId={file.uploadedBy?._id}
          size={22}
        />
        <span>{file.uploadedBy?.name || "Member"}</span>
      </div>

      <div className="col-size">{file.size}</div>
      <div className="col-date">{formattedTime}</div>

      <div className="col-actions file-list-actions-col">
        <button
          className="list-action-btn menu-action-hover"
          title="Preview"
          onClick={() => onPreview(file)}
        >
          <Icon name="eye" size={15} />
        </button>

        <a
          href={downloadUrl}
          download={file.originalName}
          className="list-action-btn menu-action-hover"
          title="Download"
          onClick={() => onDownloadNotify(file.originalName)}
        >
          <Icon name="download" size={15} />
        </a>

        {isAiSupported && (
          <button
            className="list-action-btn ai-accent menu-action-hover"
            title="Analyze with AI"
            onClick={() => window.open(`/ai-study/${fileId}`, "_blank", "noopener,noreferrer")}
          >
            <Sparkles size={15} />
          </button>
        )}

        {(file.canDelete || isGroupAdmin) && (
          <button
            className="list-action-btn danger"
            title="Delete"
            onClick={() => onDelete(file)}
          >
            <Icon name="trash" size={15} />
          </button>
        )}
      </div>
    </div>
  );
});

export const FileCardSkeleton = React.memo(function FileCardSkeleton() {
  return (
    <div className="file-grid-card file-grid-card-skeleton" aria-hidden="true">
      <div className="file-card-preview-area">
        <div className="thumb-skeleton-shimmer" />
      </div>
      <div className="file-card-details">
        <div className="skeleton-line skeleton-title" />
        <div className="file-card-uploader-row">
          <div className="skeleton-avatar" />
          <div className="skeleton-line skeleton-uploader" />
        </div>
        <div className="file-card-meta-row">
          <div className="skeleton-line skeleton-meta" />
        </div>
      </div>
    </div>
  );
});

export const FileListRowSkeleton = React.memo(function FileListRowSkeleton() {
  return (
    <div className="file-list-row file-list-row-skeleton" aria-hidden="true">
      <div className="col-name file-list-name-col">
        <div className="skeleton-line skeleton-title" />
      </div>
      <div className="col-uploader file-list-uploader-col">
        <div className="skeleton-avatar" />
        <div className="skeleton-line skeleton-uploader" />
      </div>
      <div className="col-size"><div className="skeleton-line skeleton-meta" /></div>
      <div className="col-date"><div className="skeleton-line skeleton-meta" /></div>
      <div className="col-actions" />
    </div>
  );
});
