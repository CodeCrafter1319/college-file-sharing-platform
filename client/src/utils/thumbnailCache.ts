/**
 * Persistent user-isolated IndexedDB thumbnail Blob cache.
 * Stores actual image Blobs (never presigned URLs) keyed by userId + fileId + thumbnailVersion.
 */

export const THUMBNAIL_DB_NAME = "fs_thumbnail_cache_db";
export const THUMBNAIL_DB_VERSION = 1;
export const THUMBNAIL_STORE_NAME = "thumbnails";

// Central configurable TTL (24 hours)
export const THUMBNAIL_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

export interface ThumbnailCacheEntry {
  cacheKey: string;
  userId: string;
  fileId: string;
  thumbnailVersion: number;
  blob: Blob;
  mimeType: string;
  createdAt: number;
  expiresAt: number;
}

export interface ThumbnailCacheStats {
  hits: number;
  misses: number;
  networkFetches: number;
}

const cacheStats: ThumbnailCacheStats = {
  hits: 0,
  misses: 0,
  networkFetches: 0,
};

export function getThumbnailCacheStats(): ThumbnailCacheStats {
  return { ...cacheStats };
}

export function resetThumbnailCacheStats(): void {
  cacheStats.hits = 0;
  cacheStats.misses = 0;
  cacheStats.networkFetches = 0;
}

export function buildThumbnailCacheKey(
  userId: string,
  fileId: string,
  thumbnailVersion = 1
): string {
  return `${userId}:${fileId}:v${thumbnailVersion}`;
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
  thumbnailVersion = 1
): Promise<Blob | null> {
  if (!userId || !fileId) return null;
  const cacheKey = buildThumbnailCacheKey(userId, fileId, thumbnailVersion);

  try {
    const db = await openThumbnailDB();
    if (!db) {
      cacheStats.misses += 1;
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
      cacheStats.misses += 1;
      return null;
    }

    // Strict TTL check on every read
    if (Date.now() > entry.expiresAt) {
      cacheStats.misses += 1;
      await deleteThumbnailCacheKey(cacheKey);
      return null;
    }

    cacheStats.hits += 1;
    return entry.blob;
  } catch {
    cacheStats.misses += 1;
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
        // On QuotaExceededError, prune expired entries and retry once silently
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

// In-flight request deduplication keyed by userId:fileId:v{version}
const inFlightThumbnailFetches = new Map<string, Promise<Blob | null>>();
let r2DirectCorsBlocked =
  typeof window !== "undefined" &&
  window.sessionStorage?.getItem("fs_r2_cors_blocked") === "1";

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

/**
 * Deduplicated fetch + IndexedDB persistence for a file thumbnail Blob.
 * 1. Tries presigned R2 URL (if CORS allows) with 403 -> refresh once.
 * 2. Falls back to authenticated backend /api/files/:id/thumbnail?raw=true if R2 CORS blocks JS fetch.
 * 3. Saves valid image Blob into IndexedDB with 24h TTL.
 */
export async function fetchAndCacheThumbnailBlob(params: {
  userId: string;
  fileId: string;
  thumbnailVersion: number;
  presignedUrl: string;
  refreshPresignedUrl: () => Promise<string | null>;
  rawEndpointUrl: string;
  authToken: string | null;
}): Promise<Blob | null> {
  const {
    userId,
    fileId,
    thumbnailVersion,
    presignedUrl,
    refreshPresignedUrl,
    rawEndpointUrl,
    authToken,
  } = params;

  const dedupeKey = buildThumbnailCacheKey(userId, fileId, thumbnailVersion);
  const existing = inFlightThumbnailFetches.get(dedupeKey);
  if (existing) return existing;

  const promise = (async (): Promise<Blob | null> => {
    cacheStats.networkFetches += 1;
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
          // Cross-origin R2 CORS not enabled for fetch(); use authenticated backend proxy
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
      try {
        blob = await fetchImageBlobFromUrl(rawEndpointUrl, {
          Authorization: `Bearer ${authToken}`,
        });
      } catch {
        blob = null;
      }
    }

    if (blob) {
      await saveCachedThumbnailBlob(userId, fileId, thumbnailVersion, blob);
    }

    return blob;
  })();

  inFlightThumbnailFetches.set(dedupeKey, promise);
  try {
    return await promise;
  } finally {
    inFlightThumbnailFetches.delete(dedupeKey);
  }
}
