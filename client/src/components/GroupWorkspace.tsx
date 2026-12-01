import React, { useState, useMemo, useRef, useEffect } from "react";
import { Sparkles, FileText, Clock } from "lucide-react";
import { Icon, Avatar } from "./Icons";
import { useToast } from "./Toast/ToastContext";
import { Group, FileItem, api } from "../services/api";
import { getGroupVisual } from "./LeftSidebar";
import { FileThumbnail } from "./FileThumbnail";
import { useDebouncedValue, useThrottledCallback, throttle } from "../utils/timing";

interface GroupWorkspaceProps {
  group: Group | null;
  files: FileItem[];
  isLoadingFiles?: boolean;
  onUploadClick: () => void;
  onPreviewFile: (file: FileItem) => void;
  onDeleteFile: (file: FileItem) => void;
  onOpenGroupInfo: () => void;
  isGroupInfoOpen: boolean;
  onBackToSidebar?: () => void;
  activeMemberFilter?: { id: string; name: string } | null;
  onClearMemberFilter?: () => void;
}

// Category & badge helper
const SUPPORTED_AI_EXTS = new Set(["pdf", "doc", "docx", "ppt", "pptx", "txt", "xls", "xlsx"]);

function isSupportedAIFile(name: string): boolean {
  const ext = name.split(".").pop()?.toLowerCase() || "";
  return SUPPORTED_AI_EXTS.has(ext);
}

export function getFileCategoryInfo(name: string, mime: string) {
  const ext = name.split(".").pop()?.toUpperCase() || "";
  const lowerName = name.toLowerCase();
  const lowerMime = (mime || "").toLowerCase();

  if (lowerMime.includes("pdf") || lowerName.endsWith(".pdf")) {
    return { kind: "pdf", label: "PDF", bg: "#282828", color: "#F1F1F1" };
  }
  if (lowerMime.includes("word") || /\.(docx?|odt|rtf|txt)$/i.test(lowerName)) {
    return { kind: "doc", label: ext || "DOC", bg: "#282828", color: "#F1F1F1" };
  }
  if (lowerMime.includes("excel") || lowerMime.includes("spreadsheet") || /\.(xlsx?|csv)$/i.test(lowerName)) {
    return { kind: "xls", label: ext || "XLS", bg: "#282828", color: "#F1F1F1" };
  }
  if (lowerMime.includes("presentation") || lowerMime.includes("powerpoint") || /\.(pptx?|odp)$/i.test(lowerName)) {
    return { kind: "ppt", label: ext || "PPT", bg: "#282828", color: "#F1F1F1" };
  }
  if (lowerMime.startsWith("image/") || /\.(jpg|jpeg|png|gif|webp|svg)$/i.test(lowerName)) {
    return { kind: "img", label: ext || "IMG", bg: "#282828", color: "#F1F1F1" };
  }
  if (lowerMime.includes("zip") || lowerMime.includes("tar") || /\.(zip|rar|7z|gz|tar)$/i.test(lowerName)) {
    return { kind: "zip", label: ext || "ZIP", bg: "#282828", color: "#F1F1F1" };
  }
  if (/\.(js|jsx|ts|tsx|py|java|c|cpp|cs|html|css|json|sql|sh)$/i.test(lowerName)) {
    return { kind: "code", label: ext || "CODE", bg: "#282828", color: "#F1F1F1" };
  }
  return { kind: "file", label: ext || "FILE", bg: "#282828", color: "#F1F1F1" };
}

// Relative time format
export function formatCardTime(dateString?: string): string {
  if (!dateString) return "";
  const date = new Date(dateString);
  const now = new Date();
  const diffSec = Math.floor((now.getTime() - date.getTime()) / 1000);

  if (diffSec < 60) return "Just now";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)} min ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)} hours ago`;
  if (diffSec < 172800) return "Yesterday";
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function GroupWorkspace({
  group,
  files,
  isLoadingFiles = false,
  onUploadClick,
  onPreviewFile,
  onDeleteFile,
  onOpenGroupInfo,
  isGroupInfoOpen,
  onBackToSidebar,
  activeMemberFilter,
  onClearMemberFilter,
}: GroupWorkspaceProps) {
  const { showToast } = useToast();
  // Toolbar state
  const [searchQuery, setSearchQuery] = useState("");
  const debouncedSearchQuery = useDebouncedValue(searchQuery, 260);
  const [typeFilter, setTypeFilter] = useState("all");
  const [sortOrder, setSortOrder] = useState<"newest" | "oldest" | "largest" | "smallest">("newest");
  const [viewMode, setViewMode] = useState<"grid" | "list">(() =>
    typeof window !== "undefined" && window.innerWidth <= 768 ? "list" : "grid"
  );

  // Automatically default to row-wise list view on mobile viewports
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(max-width: 768px)");
    const handleChange = (e: MediaQueryListEvent) => {
      if (e.matches) {
        setViewMode("list");
      }
    };
    if (mq.matches) setViewMode("list");
    mq.addEventListener("change", handleChange);
    return () => mq.removeEventListener("change", handleChange);
  }, []);

  const throttledPreviewFile = useThrottledCallback(onPreviewFile, 400);
  const throttledUploadClick = useThrottledCallback(onUploadClick, 500);
  const throttledOpenGroupInfo = useThrottledCallback(onOpenGroupInfo, 300);

  // Header 3-dot dropdown state
  const [headerMenuOpen, setHeaderMenuOpen] = useState(false);
  const headerMenuRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchBoxRef = useRef<HTMLDivElement>(null);
  const [searchBoxWidth, setSearchBoxWidth] = useState<number>(300);

  // Responsive search placeholder calculation (throttled ResizeObserver)
  useEffect(() => {
    if (!searchBoxRef.current) return;
    const handleResize = throttle((entries: ResizeObserverEntry[]) => {
      for (const entry of entries) {
        if (entry.contentRect.width > 0) {
          setSearchBoxWidth(entry.contentRect.width);
        }
      }
    }, 150);
    const observer = new ResizeObserver(handleResize);
    observer.observe(searchBoxRef.current);
    return () => observer.disconnect();
  }, []);

  const searchPlaceholder = useMemo(() => {
    if (searchBoxWidth < 165) {
      return "Search...";
    }
    if (isGroupInfoOpen || searchBoxWidth < 275) {
      return "Search files...";
    }
    return "Search files in this group...";
  }, [isGroupInfoOpen, searchBoxWidth]);

  // Active file card dropdown
  const [openCardMenuId, setOpenCardMenuId] = useState<string | null>(null);

  // Drag-by-name handler so dropping onto browser tab bar or new window opens preview
  const handleFileNameDragStart = (e: React.DragEvent<HTMLElement>, fileId: string) => {
    const previewPageUrl = `${window.location.origin}/app/preview/${fileId}`;
    e.dataTransfer.effectAllowed = "copyLink";
    e.dataTransfer.setData("text/uri-list", previewPageUrl);
    e.dataTransfer.setData("text/plain", previewPageUrl);
  };
  // Incremental rendering for large groups (500+ files)
  const [visibleCount, setVisibleCount] = useState(60);
  const loadMoreRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setVisibleCount(60);
  }, [group?.id, (group as any)?._id, searchQuery, typeFilter, sortOrder]);

  useEffect(() => {
    const el = loadMoreRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisibleCount((prev) => prev + 60);
        }
      },
      { rootMargin: "300px 0px" }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [visibleCount]);

  // Close menus on outside click
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (headerMenuRef.current && !headerMenuRef.current.contains(e.target as Node)) {
        setHeaderMenuOpen(false);
      }
      const target = e.target as HTMLElement;
      if (!target.closest(".file-card-menu-wrap")) {
        setOpenCardMenuId(null);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Filter & sort files (using debounced search query)
  const processedFiles = useMemo(() => {
    return files
      .filter((file) => {
        // Search query
        if (debouncedSearchQuery.trim()) {
          const q = debouncedSearchQuery.toLowerCase();
          const matchesName = file.originalName.toLowerCase().includes(q);
          const matchesUploader = file.uploadedBy?.name?.toLowerCase().includes(q);
          if (!matchesName && !matchesUploader) return false;
        }

        // Type filter
        if (typeFilter !== "all") {
          const { kind } = getFileCategoryInfo(file.originalName, file.mimeType);
          if (typeFilter === "pdf" && kind !== "pdf") return false;
          if (typeFilter === "doc" && kind !== "doc") return false;
          if (typeFilter === "ppt" && kind !== "ppt") return false;
          if (typeFilter === "xls" && kind !== "xls") return false;
          if (typeFilter === "img" && kind !== "img") return false;
          if (typeFilter === "zip" && kind !== "zip") return false;
          if (typeFilter === "code" && kind !== "code") return false;
        }

        return true;
      })
      .sort((a, b) => {
        if (sortOrder === "newest") return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
        if (sortOrder === "oldest") return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
        if (sortOrder === "largest") return (b.fileSize || 0) - (a.fileSize || 0);
        if (sortOrder === "smallest") return (a.fileSize || 0) - (b.fileSize || 0);
        return 0;
      });
  }, [files, searchQuery, typeFilter, sortOrder]);

  if (!group) {
    return (
      <div key="empty-workspace" className="workspace-empty-container">
        <div className="workspace-empty-icon">
          <Icon name="folder" size={48} />
        </div>
        <h2>Select a group to start sharing</h2>
        <p>Choose a group from the left sidebar or create a new group with your team.</p>
      </div>
    );
  }

  const { icon: groupIcon, bg: groupBg, color: groupColor } = getGroupVisual(group.name);
  const groupId = group.id || (group as any)._id;

  return (
    <section key={groupId} className={`fileshare-workspace-panel ${isGroupInfoOpen ? "drawer-open" : ""}`}>
      {/* Subtle dark charcoal background waves (behind all content) */}
      <div className="workspace-bg-waves" aria-hidden="true">
        <svg
          className="workspace-bg-waves-svg"
          viewBox="0 0 1200 800"
          preserveAspectRatio="none"
          fill="none"
        >
          <defs>
            {/* Top-right smooth satin fold */}
            <linearGradient id="ws-wave-top" x1="0.5" y1="1" x2="0.5" y2="0">
              <stop offset="0%" stopColor="#323239" stopOpacity="0.58" />
              <stop offset="32%" stopColor="#202025" stopOpacity="0.48" />
              <stop offset="75%" stopColor="#131316" stopOpacity="0.28" />
              <stop offset="100%" stopColor="#0B0B0B" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="ws-wave-top-rim" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#3E3E47" stopOpacity="0" />
              <stop offset="35%" stopColor="#42424C" stopOpacity="0.45" />
              <stop offset="75%" stopColor="#35353D" stopOpacity="0.32" />
              <stop offset="100%" stopColor="#2A2A30" stopOpacity="0" />
            </linearGradient>

            {/* Primary sweeping bottom S-curve satin wave */}
            <linearGradient id="ws-wave-bottom-a" x1="0.55" y1="0" x2="0.45" y2="1">
              <stop offset="0%" stopColor="#3A3A43" stopOpacity="0.74" />
              <stop offset="18%" stopColor="#2A2A31" stopOpacity="0.62" />
              <stop offset="52%" stopColor="#17171B" stopOpacity="0.42" />
              <stop offset="100%" stopColor="#0B0B0B" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="ws-wave-bottom-rim" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#3C3C45" stopOpacity="0.1" />
              <stop offset="30%" stopColor="#45454F" stopOpacity="0.32" />
              <stop offset="68%" stopColor="#52525E" stopOpacity="0.52" />
              <stop offset="90%" stopColor="#3C3C45" stopOpacity="0.34" />
              <stop offset="100%" stopColor="#2B2B32" stopOpacity="0.12" />
            </linearGradient>

            {/* Secondary deeper overlapping lower wave */}
            <linearGradient id="ws-wave-bottom-b" x1="0.5" y1="0" x2="0.5" y2="1">
              <stop offset="0%" stopColor="#27272D" stopOpacity="0.58" />
              <stop offset="38%" stopColor="#16161A" stopOpacity="0.46" />
              <stop offset="100%" stopColor="#0B0B0B" stopOpacity="0.15" />
            </linearGradient>

            <filter id="ws-rim-soft" x="-10%" y="-20%" width="120%" height="140%">
              <feGaussianBlur stdDeviation="4" />
            </filter>
          </defs>

          {/* Top-right soft downward curve */}
          <path
            d="M520,-10 C615,82 785,96 995,48 C1085,28 1165,8 1235,-10 Z"
            fill="url(#ws-wave-top)"
          />
          <path
            d="M520,-10 C615,82 785,96 995,48 C1085,28 1165,8 1235,-10"
            stroke="url(#ws-wave-top-rim)"
            strokeWidth="6"
            filter="url(#ws-rim-soft)"
          />

          {/* Bottom main sweeping crest */}
          <path
            d="M-30,732 C145,768 355,698 545,622 C715,554 875,546 1045,594 C1125,616 1185,620 1235,612 L1235,830 L-30,830 Z"
            fill="url(#ws-wave-bottom-a)"
          />
          <path
            d="M-30,732 C145,768 355,698 545,622 C715,554 875,546 1045,594 C1125,616 1185,620 1235,612"
            stroke="url(#ws-wave-bottom-rim)"
            strokeWidth="7"
            filter="url(#ws-rim-soft)"
          />

          {/* Secondary lower overlapping fold */}
          <path
            d="M-30,775 C165,718 395,778 625,708 C835,644 1035,696 1235,660 L1235,830 L-30,830 Z"
            fill="url(#ws-wave-bottom-b)"
          />
        </svg>
      </div>

      {/* ==============================================================
          A. COMPACT GROUP HEADER (Height: 68px, WhatsApp Web style)
          ============================================================== */}
      <header className="workspace-compact-header">
        <div className="header-left-section" onClick={onOpenGroupInfo} role="button" tabIndex={0}>
          {onBackToSidebar && (
            <button
              className="workspace-back-btn"
              onClick={(e) => {
                e.stopPropagation();
                onBackToSidebar();
              }}
              aria-label="Back to groups"
            >
              <Icon name="arrowLeft" size={18} />
            </button>
          )}

          {/* Group Avatar */}
          <div
            className="group-header-avatar"
            style={{ backgroundColor: groupBg, color: groupColor }}
          >
            <Icon name={groupIcon} size={22} />
          </div>

          {/* Group Name */}
          <div className="group-header-title-box">
            <h2 className="group-header-title" title={group.name}>
              {group.name}
            </h2>
          </div>
        </div>

        {/* Header Right Actions */}
        <div className="header-right-actions">
          <button
            className="header-icon-action-btn"
            title="Search in this group"
            onClick={() => searchInputRef.current?.focus()}
          >
            <Icon name="search" size={18} />
          </button>

          <div className="header-menu-container" ref={headerMenuRef}>
            <button
              className="header-icon-action-btn"
              title="More options"
              onClick={() => setHeaderMenuOpen((v) => !v)}
            >
              <Icon name="more" size={18} />
            </button>

            {headerMenuOpen && (
              <div className="header-dropdown-menu">
                <button
                  className="dropdown-item"
                  onClick={() => {
                    setHeaderMenuOpen(false);
                    onOpenGroupInfo();
                  }}
                >
                  <Icon name="info" size={15} />
                  <span>Group Info</span>
                </button>
                <button
                  className="dropdown-item"
                  onClick={() => {
                    setHeaderMenuOpen(false);
                    onUploadClick();
                  }}
                >
                  <Icon name="upload" size={15} />
                  <span>Upload Files</span>
                </button>
                <button
                  className="dropdown-item"
                  onClick={() => {
                    setHeaderMenuOpen(false);
                    navigator.clipboard.writeText(group.inviteCode);
                  }}
                >
                  <Icon name="copy" size={15} />
                  <span>Copy Invite Code</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Optional Member Filter Active Banner */}
      {activeMemberFilter && (
        <div className="workspace-filter-banner">
          <div className="filter-banner-text">
            <Icon name="user" size={14} />
            <span>Showing files uploaded by <strong>{activeMemberFilter.name}</strong></span>
          </div>
          <button className="filter-banner-clear-btn" onClick={onClearMemberFilter}>
            <Icon name="x" size={13} />
            <span>Clear filter</span>
          </button>
        </div>
      )}

      {/* ==============================================================
          B. FILE TOOLBAR (Strict Order & Dimensions:
          [Search (leftmost, flex-grow:1)] [All Types] [Newest First] [Grid|List] [Upload (extreme right)]
          NO tabs above this toolbar)
          ============================================================== */}
      <div className="workspace-file-toolbar">
        {/* 1. Search Files Input (LEFTMOST, flex-grow: 1, widest) */}
        <div ref={searchBoxRef} className="toolbar-search-box">
          <Icon name="search" size={16} className="toolbar-search-icon" />
          <input
            ref={searchInputRef}
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={searchPlaceholder}
            title={searchPlaceholder}
          />
          {searchQuery && (
            <button
              className="toolbar-search-clear"
              onClick={() => setSearchQuery("")}
              aria-label="Clear search"
            >
              <Icon name="x" size={13} />
            </button>
          )}
        </div>

        {/* 2. File Type Filter */}
        <div className="toolbar-select-wrap type-select">
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            aria-label="Filter by file type"
          >
            <option value="all">All Types</option>
            <option value="pdf">PDF Documents</option>
            <option value="doc">Word / Text</option>
            <option value="ppt">Presentations</option>
            <option value="xls">Spreadsheets</option>
            <option value="img">Images</option>
            <option value="zip">Archives (ZIP)</option>
            <option value="code">Source Code</option>
          </select>
          <Icon name="chevron" size={12} className="select-chevron-icon" />
        </div>

        {/* 3. Sorting Dropdown */}
        <div className="toolbar-select-wrap sort-select">
          <select
            value={sortOrder}
            onChange={(e) => setSortOrder(e.target.value as any)}
            aria-label="Sort files"
          >
            <option value="newest">Newest First</option>
            <option value="oldest">Oldest First</option>
            <option value="largest">Largest First</option>
            <option value="smallest">Smallest First</option>
          </select>
          <Icon name="chevron" size={12} className="select-chevron-icon" />
        </div>

        {/* 4. Grid / List View Toggle */}
        <div className="toolbar-view-toggle">
          <button
            type="button"
            className={`view-toggle-btn ${viewMode === "grid" ? "active" : ""}`}
            onClick={() => setViewMode("grid")}
            title="Grid view"
          >
            <Icon name="grid" size={15} />
          </button>
          <button
            type="button"
            className={`view-toggle-btn ${viewMode === "list" ? "active" : ""}`}
            onClick={() => setViewMode("list")}
            title="List view"
          >
            <Icon name="list" size={15} />
          </button>
        </div>

        {/* 5. Upload Files Button (EXTREME RIGHT, margin-left: auto) */}
        <button className="toolbar-btn-upload" onClick={throttledUploadClick}>
          <Icon name="upload" size={15} />
          <span>Upload Files</span>
        </button>
      </div>

      {/* ==============================================================
          C. FILE DISPLAY AREA (Independent Scrollable Container)
          ============================================================== */}
      <div className="workspace-files-scroll-area">
        {isLoadingFiles ? (
          <div className="workspace-loading-state">
            <div className="spinner" />
            <span>Loading group files...</span>
          </div>
        ) : processedFiles.length === 0 ? (
          <div className="workspace-no-files">
            <div className="no-files-icon-box">
              <Icon name="fileText" size={32} />
            </div>
            <h3>{searchQuery || typeFilter !== "all" ? "No matching files" : "No files uploaded yet"}</h3>
            <p>
              {searchQuery || typeFilter !== "all"
                ? "Try adjusting your search terms or filters."
                : "Share lecture notes, practical files, presentations or assignments with this group."}
            </p>
          </div>
        ) : viewMode === "grid" ? (
          /* Responsive Grid View */
          <div className="workspace-file-grid">
            {processedFiles.slice(0, visibleCount).map((file, index) => {
              const fileId = file.id || file._id;
              const { kind, label, bg, color } = getFileCategoryInfo(file.originalName, file.mimeType);
              const isCardMenuOpen = openCardMenuId === fileId;
              const downloadUrl = api.getDownloadUrl(fileId);

              return (
                <div
                  key={fileId}
                  className="file-grid-card"
                  style={{ "--card-index": Math.min(index, 12) } as React.CSSProperties}
                >
                  {/* Card Top / Thumbnail Area */}
                  <div
                    className="file-card-preview-area"
                    onClick={() => throttledPreviewFile(file)}
                    title={`Click to preview ${file.originalName}`}
                  >
                    <FileThumbnail
                      file={file}
                      kind={kind}
                      label={label}
                      bg={bg}
                      color={color}
                    />

                    {/* Card 3-dot dropdown menu */}
                    <div
                      className="file-card-menu-wrap"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        className="file-card-menu-trigger"
                        onClick={() =>
                          setOpenCardMenuId((current) => (current === fileId ? null : fileId))
                        }
                        title="Actions"
                      >
                        <Icon name="more" size={15} />
                      </button>

                      {isCardMenuOpen && (
                        <div className="card-context-menu">
                          <button
                            className="card-context-item menu-action-hover"
                            onClick={() => {
                              setOpenCardMenuId(null);
                              onPreviewFile(file);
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
                              setOpenCardMenuId(null);
                              showToast({
                                type: "info",
                                title: "Downloading file",
                                message: file.originalName,
                                duration: 2500,
                              });
                            }}
                          >
                            <Icon name="download" size={14} />
                            <span>Download</span>
                          </a>

                          {isSupportedAIFile(file.originalName) && (
                            <button
                              className="card-context-item ai-accent menu-action-hover"
                              onClick={() => {
                                setOpenCardMenuId(null);
                                window.open(`/ai-study/${fileId}`, "_blank", "noopener,noreferrer");
                              }}
                            >
                              <Sparkles size={14} />
                              <span>Analyze with AI</span>
                            </button>
                          )}

                          {(file.canDelete || group.role === "admin") && (
                            <>
                              <div className="card-context-divider" role="separator" />
                              <button
                                className="card-context-item danger"
                                onClick={() => {
                                  setOpenCardMenuId(null);
                                  onDeleteFile(file);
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
                  </div>

                  {/* Card Bottom / File Details */}
                  <div className="file-card-details">
                    <h4
                      className="file-card-filename"
                      title={`${file.originalName} (Drag name to a new tab or window to open)`}
                      draggable
                      onDragStart={(e) => handleFileNameDragStart(e, fileId)}
                      onClick={() => onPreviewFile(file)}
                    >
                      {file.originalName}
                    </h4>

                    {/* Uploader Row */}
                    <div className="file-card-uploader-row">
                      <Avatar
                        name={file.uploadedBy?.name}
                        avatarUrl={file.uploadedBy?.avatar}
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
                        <span>{formatCardTime(file.createdAt)}</span>
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          /* List / Table View */
          <div className="workspace-file-list">
            <div className="file-list-header-row">
              <span className="col-name">Name</span>
              <span className="col-uploader">Uploaded by</span>
              <span className="col-size">Size</span>
              <span className="col-date">Date</span>
              <span className="col-actions">Actions</span>
            </div>

            {processedFiles.slice(0, visibleCount).map((file, index) => {
              const fileId = file.id || file._id;
              const { label, bg, color } = getFileCategoryInfo(file.originalName, file.mimeType);
              const downloadUrl = api.getDownloadUrl(fileId);

              return (
                <div
                  key={fileId}
                  className="file-list-row"
                  style={{ "--row-index": Math.min(index, 15) } as React.CSSProperties}
                >
                  <div className="col-name file-list-name-col" onClick={() => onPreviewFile(file)}>
                    <span
                      className="file-list-badge"
                      style={{ backgroundColor: bg, color: color }}
                    >
                      {label}
                    </span>
                    <span
                      className="file-name-text"
                      title={`${file.originalName} (Drag name to a new tab or window to open)`}
                      draggable
                      onDragStart={(e) => handleFileNameDragStart(e, fileId)}
                    >
                      {file.originalName}
                    </span>
                  </div>

                  <div className="col-uploader file-list-uploader-col">
                    <Avatar
                      name={file.uploadedBy?.name}
                      avatarUrl={file.uploadedBy?.avatar}
                      size={22}
                    />
                    <span>{file.uploadedBy?.name || "Member"}</span>
                  </div>

                  <div className="col-size">{file.size}</div>
                  <div className="col-date">{formatCardTime(file.createdAt)}</div>

                  <div className="col-actions file-list-actions-col">
                    <button
                      className="list-action-btn menu-action-hover"
                      title="Preview"
                      onClick={() => onPreviewFile(file)}
                    >
                      <Icon name="eye" size={15} />
                    </button>

                    <a
                      href={downloadUrl}
                      download={file.originalName}
                      className="list-action-btn menu-action-hover"
                      title="Download"
                      onClick={() =>
                        showToast({
                          type: "info",
                          title: "Downloading file",
                          message: file.originalName,
                          duration: 2500,
                        })
                      }
                    >
                      <Icon name="download" size={15} />
                    </a>

                    {isSupportedAIFile(file.originalName) && (
                      <button
                        className="list-action-btn ai-accent menu-action-hover"
                        title="Analyze with AI"
                        onClick={() => window.open(`/ai-study/${fileId}`, "_blank", "noopener,noreferrer")}
                      >
                        <Sparkles size={15} />
                      </button>
                    )}

                    {(file.canDelete || group.role === "admin") && (
                      <button
                        className="list-action-btn danger"
                        title="Delete"
                        onClick={() => onDeleteFile(file)}
                      >
                        <Icon name="trash" size={15} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {processedFiles.length > visibleCount && (
          <div ref={loadMoreRef} className="workspace-load-more-sentinel">
            <button
              type="button"
              className="btn-load-more-files"
              onClick={() => setVisibleCount((prev) => prev + 60)}
            >
              Showing {visibleCount} of {processedFiles.length} files · Load more
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
