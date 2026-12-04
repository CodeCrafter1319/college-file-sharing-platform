import React, { useState, useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { FileItem, api, getAuthToken, getUserInfo } from "../services/api";
import {
  hasLoadedThumb,
  markLoadedThumb,
  invalidateThumbForFile,
  writeUserCache,
} from "../utils/clientCache";
import {
  THUMB_PRIORITY,
  buildThumbnailCacheKey,
  fetchAndCacheThumbnailBlob,
  getCachedObjectUrl,
  getCachedThumbnailBlob,
  getOrCreateCachedObjectUrl,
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
  const queryClient = useQueryClient();
  const effectiveUserId = userId ?? getUserInfo()?.id ?? getUserInfo()?._id ?? null;
  const fileId = file.id || file._id;
  const thumbVersion = file.thumbnailVersion || 1;
  const stableCacheKey =
    effectiveUserId && fileId
      ? buildThumbnailCacheKey(effectiveUserId, fileId, thumbVersion)
      : "";
  const initialObjectUrl = stableCacheKey ? getCachedObjectUrl(stableCacheKey) : null;

  const containerRef = useRef<HTMLDivElement>(null);
  const retriedRefreshRef = useRef(false);

  const [isNearViewport, setIsNearViewport] = useState(priority || Boolean(initialObjectUrl));
  const [resolvedUrl, setResolvedUrl] = useState<string | null>(file.thumbnailUrl || null);
  const [displaySrc, setDisplaySrc] = useState<string | null>(initialObjectUrl);
  const [status, setStatus] = useState(
    initialObjectUrl ? "completed" : file.thumbnailStatus || "pending"
  );
  const [imgLoaded, setImgLoaded] = useState<boolean>(() =>
    Boolean(initialObjectUrl || (file.thumbnailUrl && hasLoadedThumb(effectiveUserId, file.thumbnailUrl)))
  );
  const [imgError, setImgError] = useState(false);

  const syncFileThumbnailInQueryCache = (nextUrl: string) => {
    if (!effectiveUserId || !fileId) return;
    queryClient.setQueriesData<any>(
      { queryKey: ["group-files", effectiveUserId] },
      (oldData: any) => {
        if (!oldData) return oldData;
        const patchList = (list: FileItem[]) =>
          list.map((item) =>
            (item.id || item._id) === fileId
              ? {
                  ...item,
                  thumbnailStatus: "completed" as const,
                  thumbnailUrl: nextUrl,
                  thumbnailVersion: thumbVersion,
                }
              : item
          );
        if (Array.isArray(oldData)) {
          return patchList(oldData);
        }
        if (Array.isArray(oldData.pages)) {
          const updated = {
            ...oldData,
            pages: oldData.pages.map((p: any, idx: number) => {
              const patchedFiles = Array.isArray(p.files) ? patchList(p.files) : p.files;
              if (idx === 0 && Array.isArray(patchedFiles)) {
                const gid = file.groupId?._id || (file.groupId as any);
                if (gid) {
                  writeUserCache(effectiveUserId, `group-files:${gid}:all`, patchedFiles);
                }
              }
              return { ...p, files: patchedFiles };
            }),
          };
          return updated;
        }
        return oldData;
      }
    );
  };

  const setManagedObjectUrl = (blob: Blob) => {
    const nextUrl = stableCacheKey
      ? getOrCreateCachedObjectUrl(stableCacheKey, blob)
      : URL.createObjectURL(blob);
    setDisplaySrc(nextUrl);
    setStatus("completed");
    setImgLoaded(true);
    setImgError(false);
  };

  // Sync if parent file prop updates from React Query (never downgrade a completed/cached state back to pending)
  useEffect(() => {
    if (file.thumbnailUrl) {
      setResolvedUrl(file.thumbnailUrl);
      setStatus("completed");
      setImgError(false);
      retriedRefreshRef.current = false;
    } else if (
      file.thumbnailStatus &&
      !displaySrc &&
      status !== "completed"
    ) {
      setStatus(file.thumbnailStatus);
    }
  }, [file.thumbnailUrl, file.thumbnailStatus, displaySrc, status]);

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

  // Background poll ONLY when not yet in IndexedDB and still pending/processing
  useEffect(() => {
    if (!isNearViewport || resolvedUrl || displaySrc) return;
    if (status !== "pending" && status !== "processing") return;

    let cancelled = false;
    let attempts = 0;

    const checkOnce = async () => {
      attempts += 1;
      if (cancelled || attempts > 12) return true;
      try {
        const res = await api.getThumbnailStatus(fileId);
        if (cancelled) return true;
        if (res.thumbnailUrl) {
          setResolvedUrl(res.thumbnailUrl);
          setStatus("completed");
          syncFileThumbnailInQueryCache(res.thumbnailUrl);
          return true;
        }
        if (res.thumbnailStatus === "failed" || res.thumbnailStatus === "not_applicable") {
          setStatus(res.thumbnailStatus);
          return true;
        }
      } catch {
        return true;
      }
      return false;
    };

    const timer = setInterval(async () => {
      const done = await checkOnce();
      if (done) clearInterval(timer);
    }, 1500);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [isNearViewport, resolvedUrl, displaySrc, status, fileId]);

  // 8-Step IndexedDB Thumbnail Loading Sequence:
  // Always check IndexedDB FIRST (even if stale React Query prop still says pending/processing).
  useEffect(() => {
    if (
      !isNearViewport ||
      !effectiveUserId ||
      !fileId ||
      status === "not_applicable" ||
      status === "failed"
    ) {
      return;
    }

    let cancelled = false;

    (async () => {
      const cachedBlob = await getCachedThumbnailBlob(effectiveUserId, fileId, thumbVersion);
      if (cancelled) return;

      if (cachedBlob) {
        setManagedObjectUrl(cachedBlob);
        if (file.thumbnailStatus !== "completed" && resolvedUrl) {
          syncFileThumbnailInQueryCache(resolvedUrl);
        }
        return;
      }

      if (status !== "completed" || !resolvedUrl) return;

      const fetchedBlob = await fetchAndCacheThumbnailBlob({
        userId: effectiveUserId,
        fileId,
        groupId: file.groupId?._id || (file.groupId as any) || undefined,
        thumbnailVersion: thumbVersion,
        presignedUrl: resolvedUrl,
        priority: priority ? THUMB_PRIORITY.VISIBLE : THUMB_PRIORITY.APPROACHING,
        refreshPresignedUrl: async () => {
          const refreshed = await api.getThumbnailStatus(fileId);
          if (refreshed.thumbnailUrl) {
            setResolvedUrl(refreshed.thumbnailUrl);
            syncFileThumbnailInQueryCache(refreshed.thumbnailUrl);
          }
          return refreshed.thumbnailUrl || null;
        },
        rawEndpointUrl: api.getThumbnailRawUrl(fileId),
        authToken: getAuthToken(),
      });

      if (cancelled) return;

      if (fetchedBlob) {
        setManagedObjectUrl(fetchedBlob);
        if (file.thumbnailStatus !== "completed" || file.thumbnailUrl !== resolvedUrl) {
          syncFileThumbnailInQueryCache(resolvedUrl);
        }
      } else {
        setDisplaySrc(resolvedUrl);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isNearViewport, status, effectiveUserId, fileId, thumbVersion, resolvedUrl]);

  const activeSrc = displaySrc;
  const showDocumentImage = Boolean(isNearViewport && activeSrc && !imgError);

  return (
    <div ref={containerRef} className="file-card-doc-thumbnail">
      {showDocumentImage && activeSrc ? (
        <>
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
        </>
      ) : kind === "code" ? (
        <div className="file-card-badge-preview">
          <div className="file-card-code-preview">
            <div className="code-dots">
              <span className="dot red" />
              <span className="dot yellow" />
              <span className="dot green" />
            </div>
            <div className="code-badge-label">{label}</div>
          </div>
        </div>
      ) : (
        <div className="file-card-badge-preview">
          {(status === "pending" || status === "processing") && isNearViewport && (
            <div className="thumb-pending-dot" title="Generating preview..." />
          )}
          <div className="file-card-type-pill" style={{ backgroundColor: bg, color }}>
            <span className="badge-sheet-corner" />
            <span className="badge-label-text">{label}</span>
          </div>
        </div>
      )}
    </div>
  );
});
