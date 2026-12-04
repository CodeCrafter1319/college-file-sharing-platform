/**
 * Persistent user-isolated IndexedDB Avatar Blob Cache.
 * Separate from thumbnailCache (fs_thumbnail_cache_db) to isolate profile photos.
 * Stores actual image Blobs keyed by `${ownerUserId}:${avatarVersion}` with a 24h TTL.
 */

export const AVATAR_DB_NAME = "fs_avatar_cache_db";
export const AVATAR_DB_VERSION = 1;
export const AVATAR_STORE_NAME = "avatars";

// Configurable 24-hour TTL
export const AVATAR_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

export interface AvatarCacheEntry {
  cacheKey: string;
  userId: string;
  avatarVersion: string;
  blob: Blob;
  mimeType: string;
  size: number;
  createdAt: number;
  expiresAt: number;
}

export interface AvatarCacheStats {
  hits: number;
  misses: number;
  networkFetches: number;
  refreshes: number;
}

const avatarStats: AvatarCacheStats = {
  hits: 0,
  misses: 0,
  networkFetches: 0,
  refreshes: 0,
};

export function getAvatarCacheStats(): AvatarCacheStats {
  return { ...avatarStats };
}

if (typeof window !== "undefined") {
  (window as any).__FS_AVATAR_CACHE_STATS__ = getAvatarCacheStats;
}

/**
 * Derive a stable cache version from an avatar URL, stripping transient
 * R2 presigned signature query parameters so the cache key stays constant
 * across token/session refreshes.
 */
export function extractAvatarVersion(avatarUrl?: string | null): string {
  if (!avatarUrl) return "";
  try {
    const parsed = new URL(avatarUrl, typeof window !== "undefined" ? window.location.origin : "http://localhost");
    // Strip R2/S3 presigned signature params
    if (parsed.searchParams.has("X-Amz-Signature") || parsed.searchParams.has("X-Amz-Date")) {
      return parsed.pathname.replace(/^\/+/, "");
    }
    return `${parsed.origin}${parsed.pathname}${parsed.search}`;
  } catch {
    const qIdx = avatarUrl.indexOf("?");
    return qIdx >= 0 ? avatarUrl.slice(0, qIdx) : avatarUrl;
  }
}

export function buildAvatarCacheKey(ownerUserId: string, avatarVersion: string): string {
  return `${ownerUserId}:${avatarVersion}`;
}

let dbPromise: Promise<IDBDatabase | null> | null = null;
const inFlightAvatarFetches = new Map<string, Promise<Blob | null>>();

function openAvatarDB(): Promise<IDBDatabase | null> {
  if (typeof window === "undefined" || typeof indexedDB === "undefined") {
    return Promise.resolve(null);
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const req = indexedDB.open(AVATAR_DB_NAME, AVATAR_DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(AVATAR_STORE_NAME)) {
          const store = db.createObjectStore(AVATAR_STORE_NAME, { keyPath: "cacheKey" });
          store.createIndex("by_userId", "userId", { unique: false });
          store.createIndex("by_expiresAt", "expiresAt", { unique: false });
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        db.onversionchange = () => {
          db.close();
          dbPromise = null;
        };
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

export async function getCachedAvatarBlob(
  ownerUserId: string,
  avatarVersion: string,
  trackStats = true
): Promise<Blob | null> {
  if (!ownerUserId || !avatarVersion) return null;
  const db = await openAvatarDB();
  if (!db) return null;

  const cacheKey = buildAvatarCacheKey(ownerUserId, avatarVersion);

  return new Promise<Blob | null>((resolve) => {
    try {
      const tx = db.transaction(AVATAR_STORE_NAME, "readwrite");
      const store = tx.objectStore(AVATAR_STORE_NAME);
      const req = store.get(cacheKey);
      req.onsuccess = () => {
        const entry = req.result as AvatarCacheEntry | undefined;
        if (!entry || !entry.blob) {
          if (trackStats) avatarStats.misses += 1;
          resolve(null);
          return;
        }
        if (entry.expiresAt <= Date.now()) {
          store.delete(cacheKey);
          if (trackStats) avatarStats.misses += 1;
          resolve(null);
          return;
        }
        if (trackStats) avatarStats.hits += 1;
        resolve(entry.blob);
      };
      req.onerror = () => {
        if (trackStats) avatarStats.misses += 1;
        resolve(null);
      };
    } catch {
      resolve(null);
    }
  });
}

export async function saveCachedAvatarBlob(
  ownerUserId: string,
  avatarVersion: string,
  blob: Blob,
  ttlMs = AVATAR_CACHE_TTL_MS
): Promise<boolean> {
  if (!ownerUserId || !avatarVersion || !blob || blob.size === 0) return false;
  if (blob.type && !blob.type.startsWith("image/")) return false;
  const db = await openAvatarDB();
  if (!db) return false;

  const now = Date.now();
  const entry: AvatarCacheEntry = {
    cacheKey: buildAvatarCacheKey(ownerUserId, avatarVersion),
    userId: ownerUserId,
    avatarVersion,
    blob,
    mimeType: blob.type || "image/webp",
    size: blob.size,
    createdAt: now,
    expiresAt: now + ttlMs,
  };

  return new Promise<boolean>((resolve) => {
    try {
      const tx = db.transaction(AVATAR_STORE_NAME, "readwrite");
      tx.objectStore(AVATAR_STORE_NAME).put(entry);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function invalidateUserAvatarCache(ownerUserId: string): Promise<void> {
  if (!ownerUserId) return;
  const db = await openAvatarDB();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(AVATAR_STORE_NAME, "readwrite");
      const store = tx.objectStore(AVATAR_STORE_NAME);
      const idx = store.index("by_userId");
      const req = idx.openCursor(IDBKeyRange.only(ownerUserId));
      req.onsuccess = () => {
        const cursor = req.result;
        if (cursor) {
          cursor.delete();
          cursor.continue();
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function clearAllAvatarCache(): Promise<void> {
  const db = await openAvatarDB();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(AVATAR_STORE_NAME, "readwrite");
      tx.objectStore(AVATAR_STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

function isR2CorsBlocked(): boolean {
  try {
    return typeof sessionStorage !== "undefined" && sessionStorage.getItem("fs_r2_cors_blocked") === "1";
  } catch {
    return false;
  }
}

function markR2CorsBlocked(): void {
  try {
    if (typeof sessionStorage !== "undefined") {
      sessionStorage.setItem("fs_r2_cors_blocked", "1");
    }
  } catch {}
}

export interface FetchAvatarOptions {
  ownerUserId: string;
  avatarUrl: string;
  refreshAvatarUrl?: () => Promise<string | null>;
  rawFallbackUrl?: string;
  authToken?: string | null;
}

export async function fetchAndCacheAvatarBlob(opts: FetchAvatarOptions): Promise<Blob | null> {
  const { ownerUserId, avatarUrl, refreshAvatarUrl, rawFallbackUrl, authToken } = opts;
  if (!ownerUserId || !avatarUrl) return null;

  const version = extractAvatarVersion(avatarUrl);
  const cacheKey = buildAvatarCacheKey(ownerUserId, version);

  const cached = await getCachedAvatarBlob(ownerUserId, version);
  if (cached) return cached;

  const existingPromise = inFlightAvatarFetches.get(cacheKey);
  if (existingPromise) return existingPromise;

  const fetchPromise = (async (): Promise<Blob | null> => {
    const fetchRawFallback = async (): Promise<Blob | null> => {
      if (!rawFallbackUrl || !authToken) return null;
      try {
        avatarStats.networkFetches += 1;
        const rawRes = await fetch(rawFallbackUrl, {
          headers: { Authorization: `Bearer ${authToken}` },
        });
        if (!rawRes.ok) return null;
        const rawBlob = await rawRes.blob();
        if (!rawBlob || rawBlob.size === 0 || (rawBlob.type && !rawBlob.type.startsWith("image/"))) {
          return null;
        }
        await saveCachedAvatarBlob(ownerUserId, version, rawBlob);
        return rawBlob;
      } catch {
        return null;
      }
    };

    const isR2Url = avatarUrl.includes(".r2.cloudflarestorage.com");
    if (isR2Url && isR2CorsBlocked()) {
      const rawBlob = await fetchRawFallback();
      if (rawBlob) return rawBlob;
    }

    const attemptFetch = async (urlToFetch: string): Promise<{ blob: Blob | null; status: number; corsError: boolean }> => {
      try {
        avatarStats.networkFetches += 1;
        const res = await fetch(urlToFetch, { mode: "cors", credentials: "omit" });
        if (!res.ok) return { blob: null, status: res.status, corsError: false };
        const blob = await res.blob();
        if (!blob || blob.size === 0 || (blob.type && !blob.type.startsWith("image/"))) {
          return { blob: null, status: res.status, corsError: false };
        }
        return { blob, status: res.status, corsError: false };
      } catch (err) {
        const isTypeError = err instanceof TypeError;
        return { blob: null, status: 0, corsError: isTypeError };
      }
    };

    let result = await attemptFetch(avatarUrl);

    if (result.corsError && isR2Url) {
      markR2CorsBlocked();
      const rawBlob = await fetchRawFallback();
      if (rawBlob) return rawBlob;
    }

    // Expired presigned URL (403 / 401 / 404) -> refresh once and retry
    if (!result.blob && (result.status === 403 || result.status === 401 || result.status === 404) && refreshAvatarUrl) {
      avatarStats.refreshes += 1;
      const freshUrl = await refreshAvatarUrl().catch(() => null);
      if (freshUrl) {
        result = await attemptFetch(freshUrl);
        if (result.corsError && freshUrl.includes(".r2.cloudflarestorage.com")) {
          markR2CorsBlocked();
          const rawBlob = await fetchRawFallback();
          if (rawBlob) return rawBlob;
        }
      }
    }

    if (result.blob) {
      const finalVersion = extractAvatarVersion(avatarUrl);
      await saveCachedAvatarBlob(ownerUserId, finalVersion, result.blob);
      return result.blob;
    }

    return null;
  })().finally(() => {
    inFlightAvatarFetches.delete(cacheKey);
  });

  inFlightAvatarFetches.set(cacheKey, fetchPromise);
  return fetchPromise;
}

/**
 * BroadcastChannel helper for instant cross-tab avatar invalidation/sync.
 */
export function notifyAvatarUpdatedAcrossTabs(ownerUserId: string): void {
  try {
    if (typeof BroadcastChannel !== "undefined") {
      const ch = new BroadcastChannel("fs_avatar_sync");
      ch.postMessage({ type: "avatar-updated", userId: ownerUserId, ts: Date.now() });
      ch.close();
    }
  } catch {}
}
