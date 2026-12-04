import React, { useEffect, useRef, useState } from "react";
import { api, getAuthToken, getUserInfo, setUserInfo } from "../services/api";
import {
  extractAvatarVersion,
  fetchAndCacheAvatarBlob,
  getCachedAvatarBlob,
} from "../utils/avatarCache";

export function Icon({ name, size = 16, className = "" }: { name: string; size?: number; className?: string }) {
  const paths: Record<string, React.ReactNode> = {
    dashboard: (
      <>
        <rect width="7" height="9" x="3" y="3" rx="1" />
        <rect width="7" height="5" x="14" y="3" rx="1" />
        <rect width="7" height="9" x="14" y="12" rx="1" />
        <rect width="7" height="5" x="3" y="16" rx="1" />
      </>
    ),
    users: (
      <>
        <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
        <path d="M16 3.13a4 4 0 0 1 0 7.75" />
      </>
    ),
    fileText: (
      <>
        <path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z" />
        <polyline points="14 2 14 8 20 8" />
        <line x1="16" x2="8" y1="13" y2="13" />
        <line x1="16" x2="8" y1="17" y2="17" />
        <line x1="10" x2="8" y1="9" y2="9" />
      </>
    ),
    share: (
      <>
        <circle cx="18" cy="5" r="3" />
        <circle cx="6" cy="12" r="3" />
        <circle cx="18" cy="19" r="3" />
        <line x1="8.59" x2="15.42" y1="13.51" y2="17.49" />
        <line x1="15.41" x2="8.59" y1="6.51" y2="10.49" />
      </>
    ),
    copy: (
      <>
        <rect width="14" height="14" x="8" y="8" rx="2" ry="2" />
        <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
      </>
    ),
    plus: (
      <>
        <line x1="12" x2="12" y1="5" y2="19" />
        <line x1="5" x2="19" y1="12" y2="12" />
      </>
    ),
    activity: <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />,
    folder: (
      <path d="M3 6.5A1.5 1.5 0 0 1 4.5 5h5l2 2h8A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z" />
    ),
    search: (
      <>
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-4-4" />
      </>
    ),
    upload: (
      <>
        <path d="M12 16V4M7 9l5-5 5 5" />
        <path d="M5 15v4h14v-4" />
      </>
    ),
    download: (
      <>
        <path d="M12 4v12M7 11l5 5 5-5" />
        <path d="M5 20h14" />
      </>
    ),
    eye: (
      <>
        <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12z" />
        <circle cx="12" cy="12" r="2.5" />
      </>
    ),
    more: (
      <>
        <circle cx="12" cy="5" r="1.5" fill="currentColor" />
        <circle cx="12" cy="12" r="1.5" fill="currentColor" />
        <circle cx="12" cy="19" r="1.5" fill="currentColor" />
      </>
    ),
    grid: (
      <>
        <rect x="3" y="3" width="7" height="7" rx="1" />
        <rect x="14" y="3" width="7" height="7" rx="1" />
        <rect x="3" y="14" width="7" height="7" rx="1" />
        <rect x="14" y="14" width="7" height="7" rx="1" />
      </>
    ),
    list: (
      <>
        <path d="M9 6h11M9 12h11M9 18h11" />
        <path d="M4 6h.01M4 12h.01M4 18h.01" />
      </>
    ),
    x: <path d="m6 6 12 12M18 6 6 18" />,
    check: <path d="m5 12 4 4L19 6" />,
    sun: (
      <>
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
      </>
    ),
    moon: <path d="M20 15.5A8.5 8.5 0 0 1 8.5 4 8.5 8.5 0 1 0 20 15.5z" />,
    user: (
      <>
        <circle cx="12" cy="8" r="3" />
        <path d="M5 20a7 7 0 0 1 14 0" />
      </>
    ),
    clock: (
      <>
        <circle cx="12" cy="12" r="8" />
        <path d="M12 7v5l3 2" />
      </>
    ),
    settings: (
      <>
        <circle cx="12" cy="12" r="3" />
        <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
      </>
    ),
    trash: (
      <>
        <polyline points="3 6 5 6 21 6" />
        <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
        <line x1="10" x2="10" y1="11" y2="17" />
        <line x1="14" x2="14" y1="11" y2="17" />
      </>
    ),
    bell: (
      <>
        <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
        <path d="M10 21h4" />
      </>
    ),
    chevron: <path d="m6 9 6 6 6-6" />,
    chevronRight: <polyline points="9 18 15 12 9 6" />,
    arrowLeft: (
      <>
        <line x1="19" x2="5" y1="12" y2="12" />
        <polyline points="12 19 5 12 12 5" />
      </>
    ),
    logout: (
      <>
        <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
        <polyline points="16 17 21 12 16 7" />
        <line x1="21" x2="9" y1="12" y2="12" />
      </>
    ),
    shield: <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />,
    book: (
      <>
        <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z" />
        <path d="M4 5.5v15M6.5 18H20" />
      </>
    ),
    link: (
      <>
        <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
        <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
      </>
    ),
    info: (
      <>
        <circle cx="12" cy="12" r="10" />
        <line x1="12" y1="16" x2="12" y2="12" />
        <line x1="12" y1="8" x2="12.01" y2="8" />
      </>
    ),
    code: (
      <>
        <polyline points="16 18 22 12 16 6" />
        <polyline points="8 6 2 12 8 18" />
      </>
    ),
    image: (
      <>
        <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
        <circle cx="8.5" cy="8.5" r="1.5" />
        <polyline points="21 15 16 10 5 21" />
      </>
    ),
    video: (
      <>
        <polygon points="23 7 16 12 23 17 23 7" />
        <rect x="1" y="5" width="15" height="14" rx="2" ry="2" />
      </>
    ),
    music: (
      <>
        <path d="M9 18V5l12-2v13" />
        <circle cx="6" cy="18" r="3" />
        <circle cx="18" cy="16" r="3" />
      </>
    ),
    archive: (
      <>
        <polyline points="21 8 21 21 3 21 3 8" />
        <rect x="1" y="3" width="22" height="5" />
        <line x1="10" y1="12" x2="14" y2="12" />
      </>
    ),
    laptop: (
      <>
        <rect x="2" y="3" width="20" height="14" rx="2" ry="2" />
        <line x1="2" y1="20" x2="22" y2="20" />
      </>
    ),
    gradCap: (
      <>
        <path d="M22 10v6M2 10l10-5 10 5-10 5z" />
        <path d="M6 12v5c3 3 9 3 12 0v-5" />
      </>
    ),
  };

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      style={{ display: "inline-block", verticalAlign: "middle", flexShrink: 0 }}
    >
      {paths[name] || <circle cx="12" cy="12" r="9" />}
    </svg>
  );
}

function resolveAvatarOwnerId(avatarUrl?: string, explicitUserId?: string | null): string {
  if (explicitUserId) return explicitUserId;
  if (avatarUrl) {
    const match = avatarUrl.match(/avatars\/([a-f0-9]{24})-/i);
    if (match?.[1]) return match[1];
  }
  const current = getUserInfo();
  return current?.id || current?._id || "shared";
}

export function Avatar({
  name,
  size = 32,
  avatarUrl,
  userId,
}: {
  name?: string;
  size?: number;
  avatarUrl?: string;
  userId?: string | null;
}) {
  const isDirectLocal = Boolean(
    avatarUrl && (avatarUrl.startsWith("blob:") || avatarUrl.startsWith("data:"))
  );
  const [resolvedSrc, setResolvedSrc] = useState<string | null>(() =>
    isDirectLocal ? avatarUrl || null : null
  );
  const [imgError, setImgError] = useState(false);
  const objectUrlRef = useRef<string | null>(null);
  const retriedRef = useRef(false);

  useEffect(() => {
    return () => {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    setImgError(false);
    retriedRef.current = false;

    if (!avatarUrl) {
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
      setResolvedSrc(null);
      return;
    }

    if (avatarUrl.startsWith("blob:") || avatarUrl.startsWith("data:")) {
      setResolvedSrc(avatarUrl);
      return;
    }

    let cancelled = false;
    const ownerId = resolveAvatarOwnerId(avatarUrl, userId);
    const version = extractAvatarVersion(avatarUrl);
    const currentUserId = getUserInfo()?.id || getUserInfo()?._id;
    const isCurrentUser = Boolean(currentUserId && ownerId === currentUserId);
    const isR2Avatar = avatarUrl.includes("avatars/");

    const applyBlob = (blob: Blob) => {
      const nextUrl = URL.createObjectURL(blob);
      if (objectUrlRef.current && objectUrlRef.current !== nextUrl) {
        URL.revokeObjectURL(objectUrlRef.current);
      }
      objectUrlRef.current = nextUrl;
      setResolvedSrc(nextUrl);
      setImgError(false);
    };

    (async () => {
      const cached = await getCachedAvatarBlob(ownerId, version);
      if (cancelled) return;
      if (cached) {
        applyBlob(cached);
        return;
      }

      const fetched = await fetchAndCacheAvatarBlob({
        ownerUserId: ownerId,
        avatarUrl,
        refreshAvatarUrl: isCurrentUser
          ? async () => {
              const freshUser = await api.getMe();
              setUserInfo(freshUser);
              return freshUser.avatar || null;
            }
          : undefined,
        rawFallbackUrl: isR2Avatar && ownerId !== "shared" ? api.getAvatarRawUrl(ownerId) : undefined,
        authToken: getAuthToken(),
      });

      if (cancelled) return;
      if (fetched) {
        applyBlob(fetched);
      } else {
        // Fallback to direct URL only if non-R2 (e.g. Google OAuth); otherwise show initial fallback
        if (!avatarUrl.includes(".r2.cloudflarestorage.com")) {
          setResolvedSrc(avatarUrl);
        } else {
          setImgError(true);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [avatarUrl, userId]);

  if (avatarUrl && resolvedSrc && !imgError) {
    return (
      <img
        src={resolvedSrc}
        alt={name || "User"}
        decoding="async"
        onError={async () => {
          if (!retriedRef.current && avatarUrl && !avatarUrl.startsWith("blob:") && !avatarUrl.startsWith("data:")) {
            retriedRef.current = true;
            const ownerId = resolveAvatarOwnerId(avatarUrl, userId);
            const currentUserId = getUserInfo()?.id || getUserInfo()?._id;
            if (currentUserId && ownerId === currentUserId) {
              try {
                const fresh = await api.getMe();
                if (fresh.avatar) {
                  setUserInfo(fresh);
                  const blob = await fetchAndCacheAvatarBlob({
                    ownerUserId: ownerId,
                    avatarUrl: fresh.avatar,
                    rawFallbackUrl: fresh.avatar.includes("avatars/") ? api.getAvatarRawUrl(ownerId) : undefined,
                    authToken: getAuthToken(),
                  });
                  if (blob) {
                    const nextUrl = URL.createObjectURL(blob);
                    if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
                    objectUrlRef.current = nextUrl;
                    setResolvedSrc(nextUrl);
                    return;
                  }
                }
              } catch {}
            }
          }
          setImgError(true);
        }}
        style={{
          width: size,
          height: size,
          borderRadius: "50%",
          objectFit: "cover",
          flexShrink: 0,
        }}
      />
    );
  }

  const initial = (name || "U").trim().charAt(0).toUpperCase();
  const colors = [
    { bg: "#282828", text: "#F1F1F1" },
    { bg: "#303030", text: "#F1F1F1" },
    { bg: "#383838", text: "#F1F1F1" },
    { bg: "#242424", text: "#F1F1F1" },
  ];
  const charCode = initial.charCodeAt(0) || 0;
  const color = colors[charCode % colors.length];

  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: "50%",
        backgroundColor: color.bg,
        color: color.text,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontWeight: 600,
        fontSize: Math.max(11, Math.round(size * 0.42)),
        flexShrink: 0,
        userSelect: "none",
      }}
    >
      {initial}
    </div>
  );
}
