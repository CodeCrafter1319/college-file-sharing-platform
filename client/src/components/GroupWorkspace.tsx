import React, { useState, useMemo, useRef, useEffect, useCallback } from "react";
import { FileText, X } from "lucide-react";
import { Icon, Avatar } from "./Icons";
import { useToast } from "./Toast/ToastContext";
import { Group, FileItem } from "../services/api";
import { getGroupVisual } from "./LeftSidebar";
import {
  FileGridCard,
  FileListRow,
  FileCardSkeleton,
  FileListRowSkeleton,
} from "./FileCards";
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
  activeMemberFilter?: { id: string; name: string; avatar?: string } | null;
  onClearMemberFilter?: () => void;
  totalFilesCount?: number;
  hasMoreFiles?: boolean;
  isFetchingMoreFiles?: boolean;
  onLoadMoreFiles?: () => void;
  onVisibleBatchReach?: (batch: number) => void;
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
  totalFilesCount,
  hasMoreFiles = false,
  isFetchingMoreFiles = false,
  onLoadMoreFiles,
  onVisibleBatchReach,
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
  const scrollAreaRef = useRef<HTMLDivElement>(null);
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
    if (activeMemberFilter) {
      return searchBoxWidth < 235 ? "Search member files..." : "Search this member's files...";
    }
    if (isGroupInfoOpen || searchBoxWidth < 275) {
      return "Search files...";
    }
    return "Search files in this group...";
  }, [activeMemberFilter, isGroupInfoOpen, searchBoxWidth]);

  // Reset search query when entering/leaving member files or switching member
  const prevMemberFilterIdRef = useRef<string | null>(activeMemberFilter?.id || null);
  useEffect(() => {
    const nextId = activeMemberFilter?.id || null;
    if (prevMemberFilterIdRef.current !== nextId) {
      prevMemberFilterIdRef.current = nextId;
      setSearchQuery("");
    }
  }, [activeMemberFilter?.id]);

  const handleClearMemberFilter = () => {
    setSearchQuery("");
    if (onClearMemberFilter) {
      onClearMemberFilter();
    }
  };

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
  const loadMoreRef = useRef<HTMLDivElement>(null);
  const lastReportedBatchRef = useRef(1);
  const scrollRafRef = useRef<number | null>(null);
  const scrollStopTimerRef = useRef<number | null>(null);
  const [containerSize, setContainerSize] = useState({ width: 1024, height: 760 });
  const [rowRange, setRowRange] = useState({ startRow: 0, endRow: 10 });

  const normalizedDebouncedQuery = debouncedSearchQuery.trim().toLowerCase();
  const isFilteringActive = normalizedDebouncedQuery.length > 0 || typeFilter !== "all";

  useEffect(() => {
    lastReportedBatchRef.current = 1;
    setRowRange({ startRow: 0, endRow: 10 });
    if (scrollAreaRef.current) {
      delete scrollAreaRef.current.dataset.scrolling;
    }
  }, [group?.id, (group as any)?._id, normalizedDebouncedQuery, typeFilter, sortOrder, viewMode]);

  // Measure scroll container via ResizeObserver for accurate grid/list virtualization
  useEffect(() => {
    const el = scrollAreaRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (w > 0 && h > 0) {
        setContainerSize((prev) =>
          prev.width === w && prev.height === h ? prev : { width: w, height: h }
        );
      }
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [group?.id, (group as any)?._id]);

  useEffect(() => {
    return () => {
      if (scrollRafRef.current !== null) {
        cancelAnimationFrame(scrollRafRef.current);
      }
      if (scrollStopTimerRef.current !== null) {
        window.clearTimeout(scrollStopTimerRef.current);
      }
    };
  }, []);

  // Reduce discrete mouse-wheel scroll sensitivity by ~28% while preserving native trackpad & touch scrolling
  useEffect(() => {
    const el = scrollAreaRef.current;
    if (!el) return;

    const MOUSE_WHEEL_MULTIPLIER = 0.72; // ~28% slower than browser default

    const handleWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.deltaX !== 0 || e.deltaY === 0) return;
      // Preserve natural high-precision trackpad scrolling (small pixel deltas)
      if (e.deltaMode === 0 && Math.abs(e.deltaY) < 40) return;
      if (el.scrollHeight <= el.clientHeight) return;

      let pixelDelta = e.deltaY;
      if (e.deltaMode === 1) {
        pixelDelta *= 16;
      } else if (e.deltaMode === 2) {
        pixelDelta *= el.clientHeight;
      }

      const scaledDelta = pixelDelta * MOUSE_WHEEL_MULTIPLIER;
      const nextScrollTop = el.scrollTop + scaledDelta;
      const maxScroll = el.scrollHeight - el.clientHeight;

      // Allow native overscroll/chaining at exact top/bottom boundaries
      if ((el.scrollTop <= 0 && scaledDelta < 0) || (el.scrollTop >= maxScroll && scaledDelta > 0)) {
        return;
      }

      e.preventDefault();
      el.scrollTop = Math.max(0, Math.min(maxScroll, nextScrollTop));
    };

    el.addEventListener("wheel", handleWheel, { passive: false });
    return () => {
      el.removeEventListener("wheel", handleWheel);
    };
  }, [group?.id, (group as any)?._id]);

  // Load remaining pages when search or type filtering is active so paginated files are included
  useEffect(() => {
    if (isFilteringActive && hasMoreFiles && !isFetchingMoreFiles && onLoadMoreFiles) {
      onLoadMoreFiles();
    }
  }, [isFilteringActive, hasMoreFiles, isFetchingMoreFiles, onLoadMoreFiles, files.length]);

  useEffect(() => {
    const el = loadMoreRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          if (onVisibleBatchReach) {
            const currentBatch = Math.max(2, Math.ceil(files.length / 12));
            onVisibleBatchReach(currentBatch);
          }
          if (hasMoreFiles && !isFetchingMoreFiles && onLoadMoreFiles) {
            onLoadMoreFiles();
          }
        }
      },
      {
        root: scrollAreaRef.current,
        rootMargin: "800px 0px",
      }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMoreFiles, isFetchingMoreFiles, onLoadMoreFiles, files.length, onVisibleBatchReach]);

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

  // Filter & sort files from the full group collection using normalized debounced search query
  const processedFiles = useMemo(() => {
    return files
      .filter((file) => {
        // Normalized, trimmed, case-insensitive filename search
        if (normalizedDebouncedQuery) {
          const fileName = (file.originalName || "").toLowerCase();
          if (!fileName.includes(normalizedDebouncedQuery)) return false;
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
  }, [files, normalizedDebouncedQuery, typeFilter, sortOrder]);

  const handleToggleMenu = useCallback((fileId: string) => {
    setOpenCardMenuId((current) => (current === fileId ? null : fileId));
  }, []);

  const handleCloseMenu = useCallback(() => {
    setOpenCardMenuId(null);
  }, []);

  const handleDownloadNotify = useCallback(
    (fileName: string) => {
      showToast({
        type: "info",
        title: "Downloading file",
        message: fileName,
        duration: 2500,
      });
    },
    [showToast]
  );

  // Virtualization metrics (grid & list) — quantized by CHUNK_ROWS to avoid per-row mount churn
  const OVERSCAN_ROWS = 8;
  const CHUNK_ROWS = 4;
  const virtualMetrics = useMemo(() => {
    const isGrid = viewMode === "grid";
    const horizontalPad = containerSize.width <= 768 ? 32 : 48;
    const innerWidth = Math.max(235, containerSize.width - horizontalPad);
    const cols = isGrid ? Math.max(1, Math.floor((innerWidth + 18) / (235 + 18))) : 1;
    const rowHeight = isGrid ? 217 + 18 : 56;
    const totalRows = Math.ceil(processedFiles.length / cols);
    const visibleRows = Math.max(1, Math.ceil((containerSize.height || 760) / rowHeight));
    const startRow = Math.max(0, Math.min(rowRange.startRow, Math.max(0, totalRows - 1)));
    const endRow = Math.min(
      totalRows,
      Math.max(rowRange.endRow, startRow + visibleRows + OVERSCAN_ROWS)
    );
    const startIndex = startRow * cols;
    const endIndex = Math.min(processedFiles.length, endRow * cols);
    const paddingTop = startRow * rowHeight;
    const paddingBottom = Math.max(0, (totalRows - endRow) * rowHeight);
    return {
      cols,
      rowHeight,
      totalRows,
      visibleRows,
      startIndex,
      endIndex,
      paddingTop,
      paddingBottom,
    };
  }, [viewMode, containerSize, processedFiles.length, rowRange]);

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

      {/* Member Information Panel (shown when viewing a specific member's shared files) */}
      {activeMemberFilter && (
        <section className="member-info-panel" aria-label="Selected Member Information">
          <div className="member-panel-left">
            <Avatar
              name={activeMemberFilter.name}
              avatarUrl={
                activeMemberFilter.avatar ||
                files.find((f) => f.uploadedBy?._id === activeMemberFilter.id)?.uploadedBy?.avatar ||
                ""
              }
              size={42}
            />
            <div className="member-panel-meta">
              <strong className="member-panel-name">{activeMemberFilter.name}</strong>
              <span className="member-panel-subtitle">
                Viewing this member's shared files in {group.name}
              </span>
            </div>
          </div>

          <div className="member-panel-count">
            <FileText size={15} className="member-panel-count-icon" aria-hidden="true" />
            <span>
              {(() => {
                const count =
                  typeof totalFilesCount === "number"
                    ? Math.max(totalFilesCount, files.length)
                    : files.length;
                return `${count} ${count === 1 ? "File" : "Files"}`;
              })()}
            </span>
          </div>

          <div className="member-panel-actions">
            <button
              type="button"
              className="btn-clear-member-filter"
              onClick={handleClearMemberFilter}
            >
              <X size={14} aria-hidden="true" />
              <span>Clear Member Filter</span>
            </button>
          </div>
        </section>
      )}

      {/* ==============================================================
          B. FILE TOOLBAR (Strict Order & Dimensions:
          [Search (leftmost, flex-grow:1)] [All Types] [Newest First] [Grid|List] [Upload (extreme right)]
          NO tabs above this toolbar)
          ============================================================== */}
      <div className={`workspace-file-toolbar ${activeMemberFilter ? "member-view" : ""}`}>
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

        {/* 5. Upload Files Button (hidden in Member Files view to match Member Files design) */}
        {!activeMemberFilter && (
          <button className="toolbar-btn-upload" onClick={throttledUploadClick}>
            <Icon name="upload" size={15} />
            <span>Upload Files</span>
          </button>
        )}
      </div>

      {/* ==============================================================
          C. FILE DISPLAY AREA (Independent Scrollable Container)
          ============================================================== */}
      <div
        ref={scrollAreaRef}
        className="workspace-files-scroll-area"
        onScroll={() => {
          const el = scrollAreaRef.current;
          if (!el) return;

          // YouTube-like scroll-time hover suppression (zero React state updates)
          if (el.dataset.scrolling !== "true") {
            el.dataset.scrolling = "true";
          }
          if (scrollStopTimerRef.current !== null) {
            window.clearTimeout(scrollStopTimerRef.current);
          }
          scrollStopTimerRef.current = window.setTimeout(() => {
            scrollStopTimerRef.current = null;
            if (scrollAreaRef.current) {
              delete scrollAreaRef.current.dataset.scrolling;
            }
          }, 180);

          if (scrollRafRef.current !== null) return;
          scrollRafRef.current = requestAnimationFrame(() => {
            scrollRafRef.current = null;
            const currentEl = scrollAreaRef.current;
            if (!currentEl) return;

            // Quantize virtualized row window to CHUNK_ROWS to minimize mount/unmount churn while scrolling
            const { rowHeight, totalRows, visibleRows } = virtualMetrics;
            if (totalRows > 0) {
              const firstVisibleRow = Math.max(0, Math.floor(currentEl.scrollTop / rowHeight));
              const quantizedAnchor = Math.floor(firstVisibleRow / CHUNK_ROWS) * CHUNK_ROWS;
              const nextStart = Math.max(0, quantizedAnchor - OVERSCAN_ROWS);
              const nextEnd = Math.min(totalRows, quantizedAnchor + visibleRows + CHUNK_ROWS + OVERSCAN_ROWS);
              setRowRange((prev) =>
                prev.startRow === nextStart && prev.endRow === nextEnd
                  ? prev
                  : { startRow: nextStart, endRow: nextEnd }
              );
            }

            if (onVisibleBatchReach && files.length > 12) {
              const maxScroll = Math.max(1, currentEl.scrollHeight - currentEl.clientHeight);
              const ratio = Math.min(1, Math.max(0, currentEl.scrollTop / maxScroll));
              const totalBatches = Math.ceil(files.length / 12);
              const approxBatch = Math.max(1, Math.ceil(ratio * totalBatches));
              if (approxBatch >= 2 && approxBatch > lastReportedBatchRef.current) {
                lastReportedBatchRef.current = approxBatch;
                onVisibleBatchReach(approxBatch);
              }
            }
          });
        }}
      >
        {isLoadingFiles ? (
          viewMode === "grid" ? (
            <div className="workspace-file-grid">
              {Array.from({ length: 12 }).map((_, idx) => (
                <FileCardSkeleton key={`skel-grid-${idx}`} />
              ))}
            </div>
          ) : (
            <div className="workspace-file-list">
              <div className="file-list-header-row">
                <span className="col-name">Name</span>
                <span className="col-uploader">Uploaded by</span>
                <span className="col-size">Size</span>
                <span className="col-date">Date</span>
                <span className="col-actions">Actions</span>
              </div>
              {Array.from({ length: 8 }).map((_, idx) => (
                <FileListRowSkeleton key={`skel-list-${idx}`} />
              ))}
            </div>
          )
        ) : processedFiles.length === 0 && isFilteringActive && (hasMoreFiles || isFetchingMoreFiles) ? (
          <div className="workspace-loading-state">
            <div className="spinner" />
            <span>Searching group files...</span>
          </div>
        ) : processedFiles.length === 0 ? (
          <div className="workspace-no-files">
            <div className="no-files-icon-box">
              <Icon name="fileText" size={32} />
            </div>
            <h3>{isFilteringActive ? "No matching files" : "No files uploaded yet"}</h3>
            <p>
              {isFilteringActive
                ? "Try adjusting your search terms or filters."
                : "Share lecture notes, practical files, presentations or assignments with this group."}
            </p>
          </div>
        ) : viewMode === "grid" ? (
          /* Virtualized Responsive Grid View */
          <div
            className="workspace-file-grid"
            style={{
              paddingTop: virtualMetrics.paddingTop > 0 ? virtualMetrics.paddingTop : undefined,
              paddingBottom: virtualMetrics.paddingBottom > 0 ? virtualMetrics.paddingBottom : undefined,
            }}
          >
            {processedFiles
              .slice(virtualMetrics.startIndex, virtualMetrics.endIndex)
              .map((file, sliceIdx) => {
                const index = virtualMetrics.startIndex + sliceIdx;
                const fileId = file.id || file._id;
                const category = getFileCategoryInfo(file.originalName, file.mimeType);

                return (
                  <FileGridCard
                    key={fileId}
                    file={file}
                    fileId={fileId}
                    category={category}
                    isPriority={index < 12}
                    isMenuOpen={openCardMenuId === fileId}
                    isGroupAdmin={group.role === "admin"}
                    isAiSupported={isSupportedAIFile(file.originalName)}
                    formattedTime={formatCardTime(file.createdAt)}
                    onToggleMenu={handleToggleMenu}
                    onCloseMenu={handleCloseMenu}
                    onPreview={onPreviewFile}
                    onThrottledPreview={throttledPreviewFile}
                    onDelete={onDeleteFile}
                    onDownloadNotify={handleDownloadNotify}
                    onDragStart={handleFileNameDragStart}
                  />
                );
              })}
          </div>
        ) : (
          /* Virtualized List / Table View */
          <div className="workspace-file-list">
            <div className="file-list-header-row">
              <span className="col-name">Name</span>
              <span className="col-uploader">Uploaded by</span>
              <span className="col-size">Size</span>
              <span className="col-date">Date</span>
              <span className="col-actions">Actions</span>
            </div>

            <div
              style={{
                paddingTop: virtualMetrics.paddingTop > 0 ? virtualMetrics.paddingTop : undefined,
                paddingBottom: virtualMetrics.paddingBottom > 0 ? virtualMetrics.paddingBottom : undefined,
              }}
            >
              {processedFiles
                .slice(virtualMetrics.startIndex, virtualMetrics.endIndex)
                .map((file) => {
                  const fileId = file.id || file._id;
                  const category = getFileCategoryInfo(file.originalName, file.mimeType);

                  return (
                    <FileListRow
                      key={fileId}
                      file={file}
                      fileId={fileId}
                      category={category}
                      isGroupAdmin={group.role === "admin"}
                      isAiSupported={isSupportedAIFile(file.originalName)}
                      formattedTime={formatCardTime(file.createdAt)}
                      onPreview={onPreviewFile}
                      onDelete={onDeleteFile}
                      onDownloadNotify={handleDownloadNotify}
                      onDragStart={handleFileNameDragStart}
                    />
                  );
                })}
            </div>
          </div>
        )}

        {hasMoreFiles && (
          <div ref={loadMoreRef} className="workspace-load-more-sentinel">
            <button
              type="button"
              className="btn-load-more-files"
              disabled={isFetchingMoreFiles}
              onClick={() => {
                if (hasMoreFiles && !isFetchingMoreFiles && onLoadMoreFiles) {
                  onLoadMoreFiles();
                }
              }}
            >
              {isFetchingMoreFiles
                ? "Loading more files..."
                : `Showing ${processedFiles.length} files · Load more`}
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
