import React, { useState, useEffect, useRef } from "react";
import { FileItem, api } from "../services/api";

// Track thumbnail URLs already decoded in this browser session to avoid re-showing skeleton on group switch
const loadedThumbCache = new Set<string>();

interface FileThumbnailProps {
  file: FileItem;
  kind: string;
  label: string;
  bg: string;
  color: string;
}

export const FileThumbnail = React.memo(function FileThumbnail({
  file,
  kind,
  label,
  bg,
  color,
}: FileThumbnailProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [isNearViewport, setIsNearViewport] = useState(false);
  const [resolvedUrl, setResolvedUrl] = useState<string | null>(file.thumbnailUrl || null);
  const [status, setStatus] = useState(file.thumbnailStatus || "pending");
  const [imgLoaded, setImgLoaded] = useState<boolean>(() =>
    Boolean(file.thumbnailUrl && loadedThumbCache.has(file.thumbnailUrl))
  );
  const [imgError, setImgError] = useState(false);

  // Sync if parent file prop updates from React Query
  useEffect(() => {
    if (file.thumbnailUrl) {
      setResolvedUrl(file.thumbnailUrl);
      setStatus("completed");
      setImgError(false);
      if (loadedThumbCache.has(file.thumbnailUrl)) {
        setImgLoaded(true);
      }
    } else if (file.thumbnailStatus) {
      setStatus(file.thumbnailStatus);
    }
  }, [file.thumbnailUrl, file.thumbnailStatus]);

  // Lazy load trigger via IntersectionObserver (220px ahead of viewport)
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    if (typeof IntersectionObserver === "undefined") {
      setIsNearViewport(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setIsNearViewport(true);
          observer.disconnect();
        }
      },
      { rootMargin: "220px 0px" }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Gentle background check ONLY for newly uploaded files currently 'pending'/'processing' when visible
  useEffect(() => {
    if (!isNearViewport || resolvedUrl) return;
    if (status !== "pending" && status !== "processing") return;

    let cancelled = false;
    let attempts = 0;
    const fileId = file.id || file._id;

    const timer = setInterval(async () => {
      attempts += 1;
      if (cancelled || attempts > 3) {
        clearInterval(timer);
        return;
      }
      try {
        const res = await api.getThumbnailStatus(fileId);
        if (cancelled) return;
        if (res.thumbnailUrl) {
          setResolvedUrl(res.thumbnailUrl);
          setStatus("completed");
          clearInterval(timer);
        } else if (res.thumbnailStatus === "failed" || res.thumbnailStatus === "not_applicable") {
          setStatus(res.thumbnailStatus);
          clearInterval(timer);
        }
      } catch {
        clearInterval(timer);
      }
    }, 3000);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [isNearViewport, resolvedUrl, status, file.id, file._id]);

  const showDocumentImage = Boolean(isNearViewport && resolvedUrl && !imgError);

  if (showDocumentImage && resolvedUrl) {
    return (
      <div ref={containerRef} className="file-card-doc-thumbnail">
        {!imgLoaded && <div className="thumb-skeleton-shimmer" aria-hidden="true" />}
        <img
          src={resolvedUrl}
          alt={file.originalName}
          draggable={false}
          loading="lazy"
          decoding="async"
          className={`thumb-webp-img ${imgLoaded ? "loaded" : "loading"} ${kind === "img" ? "is-photo" : "is-doc"}`}
          onLoad={() => {
            loadedThumbCache.add(resolvedUrl);
            setImgLoaded(true);
          }}
          onError={() => {
            setImgError(true);
          }}
        />
      </div>
    );
  }

  if (kind === "code") {
    return (
      <div ref={containerRef} className="file-card-code-preview">
        <div className="code-dots">
          <span className="dot red" />
          <span className="dot yellow" />
          <span className="dot green" />
        </div>
        <div className="code-badge-label">{label}</div>
      </div>
    );
  }

  return (
    <div ref={containerRef} className="file-card-badge-preview">
      {(status === "pending" || status === "processing") && isNearViewport && (
        <div className="thumb-pending-dot" title="Generating preview..." />
      )}
      <div className="file-card-type-pill" style={{ backgroundColor: bg, color }}>
        <span className="badge-sheet-corner" />
        <span className="badge-label-text">{label}</span>
      </div>
    </div>
  );
});
