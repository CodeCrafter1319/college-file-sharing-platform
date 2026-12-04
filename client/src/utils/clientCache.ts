import type { QueryClient } from "@tanstack/react-query";
import {
  clearUserThumbnailCache,
  deleteThumbnailCacheByFile,
} from "./thumbnailCache";
import {
  clearAllAvatarCache,
  invalidateUserAvatarCache,
} from "./avatarCache";

const CACHE_PREFIX = "fs_cache_v1";

export const CACHE_TTL = {
  PROFILE_MS: 5 * 60 * 1000, // 5 min query freshness (avatar HTTP cache: 24h-7d versioned)
  GROUP_COUNT_MS: 5 * 60 * 1000, // 5 min freshness
  FILE_LIST_MS: 3 * 60 * 1000, // 3 min freshness
  THUMBNAIL_MS: 7 * 24 * 60 * 60 * 1000, // 7 days
} as const;

interface CachedEnvelope<T> {
  data: T;
  updatedAt: number;
}

function buildKey(userId: string, scope: string): string {
  return `${CACHE_PREFIX}:${userId}:${scope}`;
}

const STALE_RETENTION_MS = 24 * 60 * 60 * 1000; // Retain up to 24h for instant stale-while-revalidate

export function readUserCache<T>(
  userId: string | null | undefined,
  scope: string,
  maxAgeMs: number
): { data: T; updatedAt: number } | undefined {
  if (!userId || typeof window === "undefined") return undefined;
  try {
    const raw = window.localStorage.getItem(buildKey(userId, scope));
    if (!raw) return undefined;
    const parsed = JSON.parse(raw) as CachedEnvelope<T>;
    if (!parsed || typeof parsed.updatedAt !== "number") return undefined;
    // Only evict truly ancient entries (> 24h); entries older than maxAgeMs are still
    // returned so React Query renders instantly and revalidates in the background via initialDataUpdatedAt.
    const retentionMs = Math.max(maxAgeMs, STALE_RETENTION_MS);
    if (Date.now() - parsed.updatedAt > retentionMs) {
      window.localStorage.removeItem(buildKey(userId, scope));
      return undefined;
    }
    return parsed;
  } catch {
    return undefined;
  }
}

export function writeUserCache<T>(
  userId: string | null | undefined,
  scope: string,
  data: T
): void {
  if (!userId || typeof window === "undefined") return;
  try {
    const envelope: CachedEnvelope<T> = {
      data,
      updatedAt: Date.now(),
    };
    window.localStorage.setItem(buildKey(userId, scope), JSON.stringify(envelope));
  } catch {
    // Ignore storage quota errors
  }
}

export function removeUserCacheScope(
  userId: string | null | undefined,
  scopePrefix: string
): void {
  if (!userId || typeof window === "undefined") return;
  try {
    const prefix = buildKey(userId, scopePrefix);
    const keysToDelete: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith(prefix)) {
        keysToDelete.push(k);
      }
    }
    keysToDelete.forEach((k) => window.localStorage.removeItem(k));
  } catch {
    // Ignore
  }
}

// Per-user decoded thumbnail URL cache so switching users never leaks memory state
const thumbCacheByUser = new Map<string, Set<string>>();

export function hasLoadedThumb(userId: string | null | undefined, url: string): boolean {
  if (!userId || !url) return false;
  return thumbCacheByUser.get(userId)?.has(url) ?? false;
}

export function markLoadedThumb(userId: string | null | undefined, url: string): void {
  if (!userId || !url) return;
  let set = thumbCacheByUser.get(userId);
  if (!set) {
    set = new Set<string>();
    thumbCacheByUser.set(userId, set);
  }
  set.add(url);
}

export function invalidateThumbForFile(
  userId: string | null | undefined,
  url?: string | null,
  fileId?: string | null
): void {
  if (userId && url) {
    thumbCacheByUser.get(userId)?.delete(url);
  }
  if (fileId) {
    void deleteThumbnailCacheByFile(userId, fileId);
  }
}

export function clearAllUserCaches(queryClient: QueryClient, userId?: string | null): void {
  if (userId) {
    thumbCacheByUser.delete(userId);
    removeUserCacheScope(userId, "");
  } else {
    thumbCacheByUser.clear();
    if (typeof window !== "undefined") {
      try {
        const keysToDelete: string[] = [];
        for (let i = 0; i < window.localStorage.length; i++) {
          const k = window.localStorage.key(i);
          if (k && k.startsWith(`${CACHE_PREFIX}:`)) {
            keysToDelete.push(k);
          }
        }
        keysToDelete.forEach((k) => window.localStorage.removeItem(k));
      } catch {
        // Ignore
      }
    }
  }
  void clearUserThumbnailCache(userId);
  if (userId) {
    void invalidateUserAvatarCache(userId);
  } else {
    void clearAllAvatarCache();
  }
  queryClient.clear();
}

export function invalidateGroupCaches(queryClient: QueryClient, userId?: string | null): void {
  if (userId) {
    removeUserCacheScope(userId, "groups");
    removeUserCacheScope(userId, "group-count");
    queryClient.invalidateQueries({ queryKey: ["groups", userId] });
    queryClient.invalidateQueries({ queryKey: ["group-count", userId] });
    queryClient.invalidateQueries({ queryKey: ["dashboard-stats", userId] });
  } else {
    queryClient.invalidateQueries({ queryKey: ["groups"] });
    queryClient.invalidateQueries({ queryKey: ["group-count"] });
    queryClient.invalidateQueries({ queryKey: ["dashboard-stats"] });
  }
}

export function invalidateGroupFilesCache(
  queryClient: QueryClient,
  userId: string | null | undefined,
  groupId?: string | null
): void {
  if (userId && groupId) {
    removeUserCacheScope(userId, `group-files:${groupId}`);
    queryClient.invalidateQueries({ queryKey: ["group-files", userId, groupId] });
  } else if (userId) {
    removeUserCacheScope(userId, "group-files:");
    queryClient.invalidateQueries({ queryKey: ["group-files", userId] });
  } else {
    queryClient.invalidateQueries({ queryKey: ["group-files"] });
  }
}
