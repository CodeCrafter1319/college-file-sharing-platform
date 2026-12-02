import React, { useState, useEffect, useRef } from "react";
import { FileItem, api, getAuthToken, getUserInfo } from "../services/api";
import {
  hasLoadedThumb,
  markLoadedThumb,
  invalidateThumbForFile,
} from "../utils/clientCache";
import {
  fetchAndCacheThumbnailBlob,
  getCachedThumbnailBlob,
  getThumbnailCacheStats,
} from "../utils/thumbnailCache";

if (typeof window !== "undefined") {
  (window as any).__FS_THUMB_CACHE_STATS__ = getThumbnailCacheStats;
}

interface FileThumbnailProps {
  file: FileItem;
  kind: string;
  label: string;
  bg: string;
  color: string;
  priority?: boolean;
  userId?: string | null;
}

export const FileThumbnail = React.memo(function FileThumbnail({
  file,
  kind,
  label,
  bg,
  color,
  priority = false,
  userId,
}: FileThumbnailProps) {
  const effectiveUserId = userId ?? getUserInfo()?.id ?? getUserInfo()?._id ?? null;
  const fileId = file.id || file._id;
  const thumbVersion = file.thumbnailVersion || 1;

  const containerRef = useRef<HTMLDivElement>(null);
  const objectUrlRef = useRef<string | null>(null);
  const retriedRefreshRef = useRef(false);

  const [isNearViewport, setIsNearViewport] = useState(priority);
  const [resolvedUrl, setResolvedUrl] = useState<string | null>(file.thumbnailUrl || null);
  const [displaySrc, setDisplaySrc] = useState<string | null>(null);
  const [status, setStatus] = useState(file.thumbnailStatus || "pending");
  const [imgLoaded, setImgLoaded] = useState<boolean>(() =>
    Boolean(file.thumbnailUrl && hasLoadedThumb(effectiveUserId, file.thumbnailUrl))
  );
  const [imgError, setImgError] = useState(false);

  const setManagedObjectUrl = (blob: Blob) => {
    const nextUrl = URL.createObjectURL(blob);
    if (objectUrlRef.current && objectUrlRef.current !== nextUrl) {
      URL.revokeObjectURL(objectUrlRef.current);
    }
    objectUrlRef.current = nextUrl;
    setDisplaySrc(nextUrl);
    setImgLoaded(true);
    setImgError(false);
  };

  // Revoke any created Object URL on unmount
  useEffect(() => {
    return () => {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
    };
  }, []);

  // Sync if parent file prop updates from React Query
  useEffect(() => {
    if (file.thumbnailUrl) {
      setResolvedUrl(file.thumbnailUrl);
      setStatus("completed");
      setImgError(false);
      retriedRefreshRef.current = false;
    } else if (file.thumbnailStatus) {
      setStatus(file.thumbnailStatus);
    }
  }, [file.thumbnailUrl, file.thumbnailStatus]);

  // Lazy load trigger via IntersectionObserver (200px ahead of viewport) for non-priority thumbnails
  useEffect(() => {
    if (priority) {
      setIsNearViewport(true);
      return;
    }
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
      { rootMargin: "200px 0px" }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [priority]);

  // Gentle background check ONLY for newly uploaded files currently 'pending'/'processing' when visible
  useEffect(() => {
    if (!isNearViewport || resolvedUrl) return;
    if (status !== "pending" && status !== "processing") return;

    let cancelled = false;
    let attempts = 0;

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
  }, [isNearViewport, resolvedUrl, status, fileId]);

  // 8-Step IndexedDB Thumbnail Loading Sequence:
  // 1. Check IndexedDB for valid non-expired Blob
  // 2. If found -> create Object URL and render immediately
  // 3. If not found -> fetch Blob (presigned R2 with 403 refresh, or authenticated ?raw=true fallback)
  // 4. Validate image Blob & save to IndexedDB with 24h TTL -> render Object URL
  useEffect(() => {
    if (!isNearViewport || status !== "completed" || !effectiveUserId || !fileId) {
      return;
    }

    let cancelled = false;

    (async () => {
      const cachedBlob = await getCachedThumbnailBlob(effectiveUserId, fileId, thumbVersion);
      if (cancelled) return;

      if (cachedBlob) {
        setManagedObjectUrl(cachedBlob);
        return;
      }

      if (!resolvedUrl) return;

      const fetchedBlob = await fetchAndCacheThumbnailBlob({
        userId: effectiveUserId,
        fileId,
        thumbnailVersion: thumbVersion,
        presignedUrl: resolvedUrl,
        refreshPresignedUrl: async () => {
          const refreshed = await api.getThumbnailStatus(fileId);
          if (refreshed.thumbnailUrl) {
            setResolvedUrl(refreshed.thumbnailUrl);
          }
          return refreshed.thumbnailUrl || null;
        },
        rawEndpointUrl: api.getThumbnailRawUrl(fileId),
        authToken: getAuthToken(),
      });

      if (cancelled) return;

      if (fetchedBlob) {
        setManagedObjectUrl(fetchedBlob);
      } else {
        // Fallback to direct URL if Blob fetch could not complete (e.g. offline HTTP cache)
        setDisplaySrc(resolvedUrl);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isNearViewport, status, effectiveUserId, fileId, thumbVersion, resolvedUrl]);

  const activeSrc = displaySrc;
  const showDocumentImage = Boolean(isNearViewport && activeSrc && !imgError);

  if (showDocumentImage && activeSrc) {
    return (
      <div ref={containerRef} className="file-card-doc-thumbnail">
        {!imgLoaded && <div className="thumb-skeleton-shimmer" aria-hidden="true" />}
        <img
          src={activeSrc}
          alt={file.originalName}
          draggable={false}
          loading={priority ? "eager" : "lazy"}
          fetchPriority={priority ? "high" : "auto"}
          decoding="async"
          className={`thumb-webp-img ${imgLoaded ? "loaded" : "loading"} ${kind === "img" ? "is-photo" : "is-doc"}`}
          onLoad={() => {
            if (resolvedUrl) markLoadedThumb(effectiveUserId, resolvedUrl);
            setImgLoaded(true);
          }}
          onError={async () => {
            invalidateThumbForFile(effectiveUserId, resolvedUrl, fileId);
            if (!retriedRefreshRef.current) {
              retriedRefreshRef.current = true;
              try {
                const refreshed = await api.getThumbnailStatus(fileId);
                if (refreshed.thumbnailUrl && refreshed.thumbnailUrl !== resolvedUrl) {
                  setResolvedUrl(refreshed.thumbnailUrl);
                  setDisplaySrc(refreshed.thumbnailUrl);
                  return;
                }
              } catch {
                // Fall through to badge fallback
              }
            }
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
