/**
 * Persistent user-isolated IndexedDB thumbnail Blob cache + Priority Queue Download Manager.
 * Stores actual image Blobs (never presigned URLs) keyed by userId + fileId + thumbnailVersion.
 */

export const THUMBNAIL_DB_NAME = "fs_thumbnail_cache_db";
export const THUMBNAIL_DB_VERSION = 1;
export const THUMBNAIL_STORE_NAME = "thumbnails";

// Central configurable TTL (24 hours)
export const THUMBNAIL_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

export const THUMB_PRIORITY = {
  VISIBLE: 1,
  APPROACHING: 2,
  PREFETCH: 3,
} as const;

export type ThumbPriority = (typeof THUMB_PRIORITY)[keyof typeof THUMB_PRIORITY];

export interface ThumbnailCacheEntry {
  cacheKey: string;
  userId: string;
  fileId: string;
  thumbnailVersion: number;
  blob: Blob;
  mimeType: string;
  size: number;
  createdAt: number;
  expiresAt: number;
}

export interface ThumbnailCacheStats {
  hits: number;
  misses: number;
  networkFetches: number;
  prefetchRequests: number;
  maxObservedConcurrency: number;
  activeForeground: number;
  activeBackground: number;
  queuedCount: number;
}

const cacheStats: ThumbnailCacheStats = {
  hits: 0,
  misses: 0,
  networkFetches: 0,
  prefetchRequests: 0,
  maxObservedConcurrency: 0,
  activeForeground: 0,
  activeBackground: 0,
  queuedCount: 0,
};

export function getThumbnailCacheStats(): ThumbnailCacheStats {
  return {
    ...cacheStats,
    queuedCount: pendingQueue.length,
  };
}

export function resetThumbnailCacheStats(): void {
  cacheStats.hits = 0;
  cacheStats.misses = 0;
  cacheStats.networkFetches = 0;
  cacheStats.prefetchRequests = 0;
  cacheStats.maxObservedConcurrency = 0;
}

export function buildThumbnailCacheKey(
  userId: string,
  fileId: string,
  thumbnailVersion = 1
): string {
  return `${userId}:${fileId}:v${thumbnailVersion}`;
}

// Bounded in-memory LRU Object URL cache so virtualized cards reuse decoded blob: URLs synchronously
const MAX_OBJECT_URL_CACHE = 250;
const objectUrlLruCache = new Map<string, string>();

export function getCachedObjectUrl(cacheKey: string): string | null {
  const existing = objectUrlLruCache.get(cacheKey);
  if (!existing) return null;
  // Refresh LRU recency
  objectUrlLruCache.delete(cacheKey);
  objectUrlLruCache.set(cacheKey, existing);
  return existing;
}

export function getOrCreateCachedObjectUrl(cacheKey: string, blob: Blob): string {
  const existing = getCachedObjectUrl(cacheKey);
  if (existing) return existing;

  const url = URL.createObjectURL(blob);
  objectUrlLruCache.set(cacheKey, url);

  while (objectUrlLruCache.size > MAX_OBJECT_URL_CACHE) {
    const oldest = objectUrlLruCache.entries().next().value;
    if (!oldest) break;
    const [oldKey, oldUrl] = oldest;
    objectUrlLruCache.delete(oldKey);
    try {
      URL.revokeObjectURL(oldUrl);
    } catch {}
  }

  return url;
}

function revokeObjectUrlsByFile(userId: string | null | undefined, fileId: string): void {
  const needle = `:${fileId}:`;
  for (const [key, url] of objectUrlLruCache.entries()) {
    if (key.includes(needle) && (!userId || key.startsWith(`${userId}:`))) {
      objectUrlLruCache.delete(key);
      try {
        URL.revokeObjectURL(url);
      } catch {}
    }
  }
}

function clearObjectUrlsForUser(userId?: string | null): void {
  for (const [key, url] of objectUrlLruCache.entries()) {
    if (!userId || key.startsWith(`${userId}:`)) {
      objectUrlLruCache.delete(key);
      try {
        URL.revokeObjectURL(url);
      } catch {}
    }
  }
}

let dbPromise: Promise<IDBDatabase | null> | null = null;
let didCleanupThisSession = false;

function openThumbnailDB(): Promise<IDBDatabase | null> {
  if (typeof window === "undefined" || typeof indexedDB === "undefined") {
    return Promise.resolve(null);
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const req = indexedDB.open(THUMBNAIL_DB_NAME, THUMBNAIL_DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(THUMBNAIL_STORE_NAME)) {
          const store = db.createObjectStore(THUMBNAIL_STORE_NAME, {
            keyPath: "cacheKey",
          });
          store.createIndex("by_userId", "userId", { unique: false });
          store.createIndex("by_fileId", "fileId", { unique: false });
          store.createIndex("by_expiresAt", "expiresAt", { unique: false });
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => {
          db.close();
          dbPromise = null;
        };
        if (!didCleanupThisSession) {
          didCleanupThisSession = true;
          void pruneExpiredThumbnails(db);
        }
        resolve(db);
      };
      req.onerror = () => {
        dbPromise = null;
        resolve(null);
      };
      req.onblocked = () => {
        resolve(null);
      };
    } catch {
      dbPromise = null;
      resolve(null);
    }
  });

  return dbPromise;
}

async function pruneExpiredThumbnails(existingDb?: IDBDatabase | null): Promise<void> {
  try {
    const db = existingDb ?? (await openThumbnailDB());
    if (!db) return;

    await new Promise<void>((resolve) => {
      const tx = db.transaction(THUMBNAIL_STORE_NAME, "readwrite");
      const store = tx.objectStore(THUMBNAIL_STORE_NAME);
      const index = store.index("by_expiresAt");
      const range = IDBKeyRange.upperBound(Date.now());
      const req = index.openCursor(range);
      req.onsuccess = () => {
        const cursor = req.result;
        if (cursor) {
          cursor.delete();
          cursor.continue();
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
  } catch {
    // Ignore cleanup errors
  }
}

export async function getCachedThumbnailBlob(
  userId: string | null | undefined,
  fileId: string,
  thumbnailVersion = 1,
  countStats = true
): Promise<Blob | null> {
  if (!userId || !fileId) return null;
  const cacheKey = buildThumbnailCacheKey(userId, fileId, thumbnailVersion);

  try {
    const db = await openThumbnailDB();
    if (!db) {
      if (countStats) cacheStats.misses += 1;
      return null;
    }

    const entry = await new Promise<ThumbnailCacheEntry | undefined>((resolve) => {
      const tx = db.transaction(THUMBNAIL_STORE_NAME, "readonly");
      const store = tx.objectStore(THUMBNAIL_STORE_NAME);
      const req = store.get(cacheKey);
      req.onsuccess = () => resolve(req.result as ThumbnailCacheEntry | undefined);
      req.onerror = () => resolve(undefined);
    });

    if (!entry || !(entry.blob instanceof Blob)) {
      if (countStats) cacheStats.misses += 1;
      return null;
    }

    // Strict TTL check on every read
    if (Date.now() > entry.expiresAt) {
      if (countStats) cacheStats.misses += 1;
      await deleteThumbnailCacheKey(cacheKey);
      return null;
    }

    if (countStats) cacheStats.hits += 1;
    return entry.blob;
  } catch {
    if (countStats) cacheStats.misses += 1;
    return null;
  }
}

async function deleteThumbnailCacheKey(cacheKey: string): Promise<void> {
  try {
    const db = await openThumbnailDB();
    if (!db) return;
    await new Promise<void>((resolve) => {
      const tx = db.transaction(THUMBNAIL_STORE_NAME, "readwrite");
      tx.objectStore(THUMBNAIL_STORE_NAME).delete(cacheKey);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore
  }
}

export async function saveCachedThumbnailBlob(
  userId: string | null | undefined,
  fileId: string,
  thumbnailVersion: number,
  blob: Blob,
  ttlMs: number = THUMBNAIL_CACHE_TTL_MS
): Promise<void> {
  if (!userId || !fileId || !(blob instanceof Blob) || blob.size === 0) return;

  const now = Date.now();
  const cacheKey = buildThumbnailCacheKey(userId, fileId, thumbnailVersion);
  const entry: ThumbnailCacheEntry = {
    cacheKey,
    userId,
    fileId,
    thumbnailVersion,
    blob,
    mimeType: blob.type || "image/webp",
    size: blob.size,
    createdAt: now,
    expiresAt: now + ttlMs,
  };

  try {
    const db = await openThumbnailDB();
    if (!db) return;

    // Remove older versions of this file for this user to avoid duplicate Blobs
    await deleteOlderThumbnailVersions(db, userId, fileId, thumbnailVersion);

    await new Promise<void>((resolve) => {
      const tx = db.transaction(THUMBNAIL_STORE_NAME, "readwrite");
      tx.objectStore(THUMBNAIL_STORE_NAME).put(entry);
      tx.oncomplete = () => resolve();
      tx.onerror = async () => {
        await pruneExpiredThumbnails(db);
        resolve();
      };
    });
  } catch {
    // Gracefully handle IndexedDB quota/storage errors
  }
}

async function deleteOlderThumbnailVersions(
  db: IDBDatabase,
  userId: string,
  fileId: string,
  keepVersion: number
): Promise<void> {
  try {
    await new Promise<void>((resolve) => {
      const tx = db.transaction(THUMBNAIL_STORE_NAME, "readwrite");
      const store = tx.objectStore(THUMBNAIL_STORE_NAME);
      const index = store.index("by_fileId");
      const req = index.openCursor(IDBKeyRange.only(fileId));
      req.onsuccess = () => {
        const cursor = req.result;
        if (cursor) {
          const val = cursor.value as ThumbnailCacheEntry;
          if (val.userId === userId && val.thumbnailVersion !== keepVersion) {
            cursor.delete();
          }
          cursor.continue();
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore
  }
}

export async function deleteThumbnailCacheByFile(
  userId: string | null | undefined,
  fileId: string
): Promise<void> {
  if (!fileId) return;
  cancelFilePrefetch(fileId);
  revokeObjectUrlsByFile(userId, fileId);
  try {
    const db = await openThumbnailDB();
    if (!db) return;
    await new Promise<void>((resolve) => {
      const tx = db.transaction(THUMBNAIL_STORE_NAME, "readwrite");
      const store = tx.objectStore(THUMBNAIL_STORE_NAME);
      const index = store.index("by_fileId");
      const req = index.openCursor(IDBKeyRange.only(fileId));
      req.onsuccess = () => {
        const cursor = req.result;
        if (cursor) {
          const val = cursor.value as ThumbnailCacheEntry;
          if (!userId || val.userId === userId) {
            cursor.delete();
          }
          cursor.continue();
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore
  }
}

export async function clearUserThumbnailCache(userId?: string | null): Promise<void> {
  cancelAllPrefetch();
  clearObjectUrlsForUser(userId);
  try {
    const db = await openThumbnailDB();
    if (!db) return;
    await new Promise<void>((resolve) => {
      const tx = db.transaction(THUMBNAIL_STORE_NAME, "readwrite");
      const store = tx.objectStore(THUMBNAIL_STORE_NAME);
      if (!userId) {
        store.clear();
      } else {
        const index = store.index("by_userId");
        const req = index.openCursor(IDBKeyRange.only(userId));
        req.onsuccess = () => {
          const cursor = req.result;
          if (cursor) {
            cursor.delete();
            cursor.continue();
          }
        };
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore
  }
}

// ============================================================================
// CENTRALIZED PRIORITY QUEUE & ADAPTIVE THUMBNAIL DOWNLOAD MANAGER
// ============================================================================

export interface ThumbnailFetchParams {
  userId: string;
  fileId: string;
  groupId?: string;
  thumbnailVersion: number;
  presignedUrl: string;
  refreshPresignedUrl: () => Promise<string | null>;
  rawEndpointUrl: string;
  authToken: string | null;
  priority?: ThumbPriority;
}

interface QueuedThumbTask {
  dedupeKey: string;
  params: ThumbnailFetchParams;
  priority: ThumbPriority;
  resolve: (blob: Blob | null) => void;
  promise: Promise<Blob | null>;
}

const MAX_FOREGROUND_CONCURRENCY = 6;
const pendingQueue: QueuedThumbTask[] = [];
const inFlightThumbnailFetches = new Map<string, Promise<Blob | null>>();

let r2DirectCorsBlocked =
  typeof window !== "undefined" &&
  window.sessionStorage?.getItem("fs_r2_cors_blocked") === "1";

function getAdaptiveBackgroundConcurrency(): number {
  if (typeof navigator !== "undefined") {
    const conn = (navigator as any).connection;
    if (conn) {
      if (conn.saveData) return 1;
      const eff = String(conn.effectiveType || "").toLowerCase();
      if (eff === "slow-2g" || eff === "2g" || eff === "3g") return 1;
    }
  }
  return 3;
}

export function isConstrainedNetwork(): boolean {
  return getAdaptiveBackgroundConcurrency() < 3;
}

export function cancelGroupPrefetch(groupId: string | null | undefined): void {
  if (!groupId) return;
  for (let i = pendingQueue.length - 1; i >= 0; i--) {
    const task = pendingQueue[i];
    if (task.priority === THUMB_PRIORITY.PREFETCH && task.params.groupId === groupId) {
      pendingQueue.splice(i, 1);
      task.resolve(null);
    }
  }
}

export function cancelFilePrefetch(fileId: string): void {
  for (let i = pendingQueue.length - 1; i >= 0; i--) {
    if (pendingQueue[i].params.fileId === fileId) {
      const [removed] = pendingQueue.splice(i, 1);
      removed.resolve(null);
    }
  }
}

export function cancelAllPrefetch(): void {
  for (let i = pendingQueue.length - 1; i >= 0; i--) {
    if (pendingQueue[i].priority === THUMB_PRIORITY.PREFETCH) {
      const [removed] = pendingQueue.splice(i, 1);
      removed.resolve(null);
    }
  }
}

if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) {
      pumpQueue();
    }
  });
}

async function fetchImageBlobFromUrl(url: string, headers?: HeadersInit): Promise<Blob | null> {
  const res = await fetch(url, { headers });
  if (res.status === 403) {
    const err: any = new Error("Presigned URL expired or forbidden");
    err.status = 403;
    throw err;
  }
  if (!res.ok) {
    throw new Error(`Thumbnail HTTP ${res.status}`);
  }
  const contentType = (res.headers.get("content-type") || "").toLowerCase();
  if (!contentType.startsWith("image/")) {
    throw new Error(`Invalid thumbnail content-type: ${contentType}`);
  }
  const blob = await res.blob();
  if (!blob || blob.size === 0) {
    throw new Error("Empty thumbnail blob");
  }
  return blob;
}

async function executeThumbnailDownload(params: ThumbnailFetchParams): Promise<Blob | null> {
  const {
    userId,
    fileId,
    thumbnailVersion,
    presignedUrl,
    refreshPresignedUrl,
    rawEndpointUrl,
    authToken,
    priority = THUMB_PRIORITY.VISIBLE,
  } = params;

  cacheStats.networkFetches += 1;
  if (priority === THUMB_PRIORITY.PREFETCH) {
    cacheStats.prefetchRequests += 1;
  }

  let blob: Blob | null = null;

  if (!r2DirectCorsBlocked && presignedUrl) {
    try {
      blob = await fetchImageBlobFromUrl(presignedUrl);
    } catch (err: any) {
      if (err?.status === 403) {
        try {
          const refreshedUrl = await refreshPresignedUrl();
          if (refreshedUrl) {
            blob = await fetchImageBlobFromUrl(refreshedUrl);
          }
        } catch {
          // Fall through to raw endpoint fallback
        }
      } else if (err instanceof TypeError) {
        r2DirectCorsBlocked = true;
        try {
          window.sessionStorage?.setItem("fs_r2_cors_blocked", "1");
        } catch {
          // Ignore
        }
      }
    }
  }

  if (!blob && rawEndpointUrl && authToken) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        blob = await fetchImageBlobFromUrl(rawEndpointUrl, {
          Authorization: `Bearer ${authToken}`,
        });
        if (blob) break;
      } catch {
        if (attempt === 0) {
          await new Promise((r) => setTimeout(r, 300));
        }
      }
    }
  }

  if (blob) {
    await saveCachedThumbnailBlob(userId, fileId, thumbnailVersion, blob);
  }

  return blob;
}

function pumpQueue(): void {
  const isTabHidden = typeof document !== "undefined" && document.hidden;
  const maxBg = getAdaptiveBackgroundConcurrency();

  pendingQueue.sort((a, b) => a.priority - b.priority);

  while (pendingQueue.length > 0) {
    const next = pendingQueue[0];
    const isBg = next.priority === THUMB_PRIORITY.PREFETCH;

    if (isBg) {
      if (isTabHidden) break;
      if (cacheStats.activeBackground >= maxBg) break;
    } else {
      if (cacheStats.activeForeground >= MAX_FOREGROUND_CONCURRENCY) break;
    }

    pendingQueue.shift();

    if (isBg) cacheStats.activeBackground += 1;
    else cacheStats.activeForeground += 1;

    const totalActive = cacheStats.activeForeground + cacheStats.activeBackground;
    if (totalActive > cacheStats.maxObservedConcurrency) {
      cacheStats.maxObservedConcurrency = totalActive;
    }

    const runPromise = executeThumbnailDownload(next.params)
      .then((blob) => {
        next.resolve(blob);
        return blob;
      })
      .catch(() => {
        next.resolve(null);
        return null;
      })
      .finally(() => {
        if (isBg) cacheStats.activeBackground = Math.max(0, cacheStats.activeBackground - 1);
        else cacheStats.activeForeground = Math.max(0, cacheStats.activeForeground - 1);
        inFlightThumbnailFetches.delete(next.dedupeKey);
        pumpQueue();
      });

    inFlightThumbnailFetches.set(next.dedupeKey, runPromise);
  }
}

/**
 * Centralized priority-queued thumbnail fetcher + IndexedDB cache writer.
 * Visible thumbnails (priority 1/2) preempt background prefetching (priority 3).
 */
export function fetchAndCacheThumbnailBlob(params: ThumbnailFetchParams): Promise<Blob | null> {
  const priority = params.priority ?? THUMB_PRIORITY.VISIBLE;
  const dedupeKey = buildThumbnailCacheKey(params.userId, params.fileId, params.thumbnailVersion);

  const existingInFlight = inFlightThumbnailFetches.get(dedupeKey);
  if (existingInFlight) return existingInFlight;

  const existingQueued = pendingQueue.find((t) => t.dedupeKey === dedupeKey);
  if (existingQueued) {
    if (priority < existingQueued.priority) {
      existingQueued.priority = priority;
      existingQueued.params = { ...params, priority };
      pumpQueue();
    }
    return existingQueued.promise;
  }

  let resolveFn!: (blob: Blob | null) => void;
  const promise = new Promise<Blob | null>((resolve) => {
    resolveFn = resolve;
  });

  pendingQueue.push({
    dedupeKey,
    params: { ...params, priority },
    priority,
    resolve: resolveFn,
    promise,
  });

  pumpQueue();
  return promise;
}
